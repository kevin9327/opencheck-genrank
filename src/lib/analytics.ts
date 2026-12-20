import type {
  CitationDomainStat,
  CitationTypeStat,
  ComparisonVerdict,
  EntityScoreRow,
  ModelSurface,
  ModelVerdictRow,
  QuestionResultsResponse,
  RegionAnalysis,
  SimulationOutcome,
  SourceType,
} from "./types";

export const SOURCE_TYPE_META: Record<
  SourceType,
  { labelKo: string; accessible: boolean; actionHint: string }
> = {
  directory: {
    labelKo: "지도·플레이스·리뷰",
    accessible: true,
    actionHint: "네이버 플레이스·카카오맵 상세 정보, 대표 메뉴 사진, 방문자 리뷰 확보",
  },
  portal: {
    labelKo: "포털 블로그·카페",
    accessible: true,
    actionHint: "동네 키워드 포함 네이버 블로그 체험단·지역 맘카페 실후기 축적",
  },
  social: {
    labelKo: "SNS·유튜브",
    accessible: true,
    actionHint: "인스타그램 릴스·유튜브 쇼츠에 지역명+업종 해시태그와 매장 특징 노출",
  },
  community: {
    labelKo: "지역 커뮤니티·당근",
    accessible: true,
    actionHint: "당근 동네생활·커뮤니티 단골 후기 및 개업 프로모션 게시",
  },
  shopping: {
    labelKo: "커머스·예약 플랫폼",
    accessible: true,
    actionHint: "네이버 예약·캐치테이블·배달앱 메뉴 설명과 평점 관리",
  },
  media: {
    labelKo: "언론·매거진",
    accessible: false,
    actionHint: "지역 매체·라이프스타일 매거진 보도자료 및 로컬 큐레이션 제보",
  },
  reference: {
    labelKo: "백과·지식 문서",
    accessible: false,
    actionHint: "공식 브랜드 소개 페이지에 구조화 데이터(FAQ·Schema.org) 구축",
  },
  public: {
    labelKo: "공공·지자체",
    accessible: false,
    actionHint: "지자체 착한가격업소·로컬크리에이터 인증 및 공공 DB 등재",
  },
  other: {
    labelKo: "자사 웹·기타",
    accessible: true,
    actionHint: "공식 홈페이지·소개 페이지에 영업시간·주차·가격표 텍스트 명시",
  },
};

export function normalizeWeightPct(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  return weight <= 1 ? weight * 100 : weight;
}

/**
 * Exact GenRank.com v7.2 nDCG log-decay formula:
 * S(r, m) = [1 / (1 + log10(r))] * w_m_pct
 * - Rank 1 -> 100.0% of w_m
 * - Rank 2 ->  76.9% of w_m
 * - Rank 3 ->  67.7% of w_m
 * - Rank 5 ->  58.8% of w_m
 * - Rank 10 -> 50.0% of w_m
 */
export function computeV72ModelScore(rank: number | null, weight: number): number {
  if (rank === null || !Number.isFinite(rank) || rank < 1) return 0;
  const wPct = normalizeWeightPct(weight);
  return (1 / (1 + Math.log10(rank))) * wPct;
}

function normalizeSourceType(raw: string | null | undefined): SourceType {
  if (raw && raw in SOURCE_TYPE_META) {
    return raw as SourceType;
  }
  return "other";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function classifyEntryGrade(score: number): RegionAnalysis["entryGrade"] {
  if (score >= 68) return "진입 유망";
  if (score >= 52) return "틈새 공략";
  if (score >= 36) return "경쟁 치열";
  return "철옹성";
}

function hasBatchim(word: string): boolean {
  const trimmed = word.trim();
  if (!trimmed) return false;
  const code = trimmed.charCodeAt(trimmed.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0;
  }
  return false;
}

function josa(word: string, withB: string, withoutB: string): string {
  return `${word}${hasBatchim(word) ? withB : withoutB}`;
}

function makeExcerpt(text: string, maxLen = 190): string {
  const clean = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\|(?:\s*:?-{2,}:?\s*\|)+/g, " ")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/[|]+/g, " · ")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*·\s*){2,}/g, " · ")
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

/**
 * Compute normalized Herfindahl-Hirschman Index (0..100) from share array summing to ~1.
 * Single dominant shop -> 100; evenly split across N shops -> near 0.
 */
export function computeHhiIndex(shares: number[]): number {
  const valid = shares.filter((s) => Number.isFinite(s) && s > 0);
  if (valid.length === 0) return 0;
  if (valid.length === 1) return 100;
  const sum = valid.reduce((a, b) => a + b, 0);
  const norm = valid.map((s) => s / sum);
  const rawHhi = norm.reduce((acc, s) => acc + s * s, 0);
  const minHhi = 1 / norm.length;
  const normalized = (rawHhi - minHhi) / (1 - minHhi);
  return Math.round(clamp(normalized * 100, 0, 100));
}

/**
 * Compute 6-AI Disagreement Index (0..100) from active model entity sets:
 * Combines:
 * 1) Leader diversity: distinct #1 shops / active models with a #1 pick
 * 2) Average pairwise non-overlap (1 - Jaccard) across top-5 sets of all model pairs
 */
export function computeAiDisagreement(
  modelSets: Array<{ top1Id: string | null; topIds: string[] }>
): { disagreementIndex: number; distinctLeadersCount: number } {
  const active = modelSets.filter((m) => m.topIds.length > 0);
  if (active.length <= 1) {
    return {
      disagreementIndex: active.length === 0 ? 50 : 0,
      distinctLeadersCount: active.length === 1 && active[0].top1Id ? 1 : 0,
    };
  }

  const leaders = new Set<string>();
  for (const m of active) {
    if (m.top1Id) leaders.add(m.top1Id);
  }
  const leaderDiversity =
    active.length > 1 ? (leaders.size - 1) / (active.length - 1) : 0;

  let pairCount = 0;
  let totalNonOverlap = 0;
  for (let i = 0; i < active.length; i++) {
    const setA = new Set(active[i].topIds.slice(0, 5));
    for (let j = i + 1; j < active.length; j++) {
      const setB = new Set(active[j].topIds.slice(0, 5));
      let inter = 0;
      for (const id of setA) {
        if (setB.has(id)) inter++;
      }
      const union = setA.size + setB.size - inter;
      const jaccard = union > 0 ? inter / union : 1;
      totalNonOverlap += 1 - jaccard;
      pairCount++;
    }
  }
  const avgNonOverlap = pairCount > 0 ? totalNonOverlap / pairCount : 0;
  const combined = 0.5 * leaderDiversity + 0.5 * avgNonOverlap;

  return {
    disagreementIndex: Math.round(clamp(combined * 100, 0, 100)),
    distinctLeadersCount: leaders.size,
  };
}

export function analyzeRegion(
  result: QuestionResultsResponse,
  meta: {
    regionId: string;
    regionSlug: string;
    regionNameKo: string;
    leafKey: string;
    leafNameKo: string;
  }
): RegionAnalysis {
  const modelMap = new Map<string, ModelSurface>();
  for (const m of result.models ?? []) {
    modelMap.set(m.model_id, m);
  }

  const entityNameMap = new Map<string, { id: string; slug: string; name: string }>();
  for (const e of result.entities ?? []) {
    entityNameMap.set(e.id, e);
  }
  for (const resp of result.responses ?? []) {
    for (const e of resp.entities ?? []) {
      if (!entityNameMap.has(e.id)) {
        entityNameMap.set(e.id, { id: e.id, slug: e.slug, name: e.name });
      }
    }
  }

  // 1. Per-model verdicts + current-week v7.2 entity score
  const currentScoreByEntity = new Map<string, number>();
  const modelRanksByEntity = new Map<string, Record<string, number | null>>();
  const modelVerdicts: ModelVerdictRow[] = [];
  const disagreementInputs: Array<{ top1Id: string | null; topIds: string[] }> = [];

  const responsesByModel = new Map(
    (result.responses ?? []).map((r) => [r.model_id, r])
  );

  const orderedModels =
    result.models && result.models.length > 0
      ? [...result.models].sort(
          (a, b) => normalizeWeightPct(b.weight) - normalizeWeightPct(a.weight)
        )
      : (result.responses ?? []).map((r) => ({
          model_id: r.model_id,
          name: r.model_id,
          weight: 1 / Math.max(1, result.responses.length),
          collection: "api" as const,
        }));

  for (const model of orderedModels) {
    const resp = responsesByModel.get(model.model_id);
    const weightPct = Math.round(normalizeWeightPct(model.weight) * 10) / 10;
    const sortedEntities = [...(resp?.entities ?? [])].sort((a, b) => a.rank - b.rank);

    if (resp && resp.status === "ok" && sortedEntities.length > 0) {
      disagreementInputs.push({
        top1Id: sortedEntities[0]?.id ?? null,
        topIds: sortedEntities.map((e) => e.id),
      });
      for (const ent of sortedEntities) {
        const pts = computeV72ModelScore(ent.rank, model.weight);
        currentScoreByEntity.set(
          ent.id,
          (currentScoreByEntity.get(ent.id) ?? 0) + pts
        );
        const rec = modelRanksByEntity.get(ent.id) ?? {};
        rec[model.model_id] = ent.rank;
        modelRanksByEntity.set(ent.id, rec);
      }
    }

    modelVerdicts.push({
      modelId: model.model_id,
      name: model.name,
      weightPct,
      collection: model.collection ?? "api",
      status: resp?.status ?? "empty",
      topEntities: sortedEntities.slice(0, 6),
      citationCount: resp?.citations?.length ?? 0,
      responseExcerpt: resp?.response_text ? makeExcerpt(resp.response_text) : "",
      responseText: resp?.response_text ?? "",
      citations: resp?.citations ?? [],
    });
  }

  // 2. 4-week cells aggregation (fallback to current week responses if cells_4w absent)
  const cells = result.cells_4w?.cells ?? [];
  const entity4w = new Map<
    string,
    {
      mentions: number;
      trials: number;
      weightedMentions: number;
      rankSum: number;
      rankWeight: number;
      byModel: Record<string, { mentions: number; trials: number }>;
    }
  >();

  if (cells.length > 0) {
    for (const c of cells) {
      const wPct = normalizeWeightPct(modelMap.get(c.model_id)?.weight ?? 16.6);
      const cur = entity4w.get(c.entity_id) ?? {
        mentions: 0,
        trials: 0,
        weightedMentions: 0,
        rankSum: 0,
        rankWeight: 0,
        byModel: {},
      };
      cur.mentions += c.mentions;
      cur.trials += c.trials;
      const rate = c.trials > 0 ? c.mentions / c.trials : 0;
      cur.weightedMentions += rate * wPct;
      if (c.mean_rank !== null && c.mentions > 0) {
        cur.rankSum += c.mean_rank * c.mentions;
        cur.rankWeight += c.mentions;
      }
      cur.byModel[c.model_id] = { mentions: c.mentions, trials: c.trials };
      entity4w.set(c.entity_id, cur);
    }
  } else {
    for (const mv of modelVerdicts) {
      if (mv.status !== "ok") continue;
      for (const ent of mv.topEntities) {
        const cur = entity4w.get(ent.id) ?? {
          mentions: 0,
          trials: 0,
          weightedMentions: 0,
          rankSum: 0,
          rankWeight: 0,
          byModel: {},
        };
        cur.mentions += 1;
        cur.trials += 1;
        cur.weightedMentions += mv.weightPct;
        cur.rankSum += ent.rank;
        cur.rankWeight += 1;
        cur.byModel[mv.modelId] = { mentions: 1, trials: 1 };
        entity4w.set(ent.id, cur);
      }
    }
  }

  const totalWeightedMentions = Array.from(entity4w.values()).reduce(
    (sum, item) => sum + item.weightedMentions,
    0
  );

  const entityIds = new Set<string>([
    ...currentScoreByEntity.keys(),
    ...entity4w.keys(),
  ]);

  const rawRows: Omit<EntityScoreRow, "rank">[] = [];
  for (const id of entityIds) {
    const info = entityNameMap.get(id) ?? { id, slug: id, name: id };
    const stats = entity4w.get(id);
    const currentWeekScore =
      Math.round((currentScoreByEntity.get(id) ?? 0) * 10) / 10;
    const weightedShare4w =
      totalWeightedMentions > 0 && stats
        ? stats.weightedMentions / totalWeightedMentions
        : 0;
    const mentions4w = stats?.mentions ?? 0;
    const trials4w = stats?.trials ?? 0;
    const inclusionRate4w = trials4w > 0 ? mentions4w / trials4w : 0;
    const meanRank4w =
      stats && stats.rankWeight > 0
        ? Math.round((stats.rankSum / stats.rankWeight) * 10) / 10
        : null;

    rawRows.push({
      id,
      slug: info.slug,
      name: info.name,
      currentWeekScore,
      weightedShare4w,
      mentions4w,
      trials4w,
      inclusionRate4w,
      meanRank4w,
      modelRanks: modelRanksByEntity.get(id) ?? {},
      modelMentions4w: stats?.byModel ?? {},
    });
  }

  rawRows.sort((a, b) => {
    if (b.currentWeekScore !== a.currentWeekScore) {
      return b.currentWeekScore - a.currentWeekScore;
    }
    if (b.weightedShare4w !== a.weightedShare4w) {
      return b.weightedShare4w - a.weightedShare4w;
    }
    return b.mentions4w - a.mentions4w;
  });

  const incumbents: EntityScoreRow[] = rawRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const sharesForHhi = incumbents
    .map((e) => (e.weightedShare4w > 0 ? e.weightedShare4w : e.currentWeekScore))
    .filter((v) => v > 0);
  const hhiIndex = computeHhiIndex(sharesForHhi);

  const shareTotal = sharesForHhi.reduce((a, b) => a + b, 0);
  const top3SharePct =
    shareTotal > 0
      ? Math.round(
          (sharesForHhi.slice(0, 3).reduce((a, b) => a + b, 0) / shareTotal) *
            100
        )
      : 0;

  const { disagreementIndex, distinctLeadersCount } =
    computeAiDisagreement(disagreementInputs);

  // 3. Citations aggregation across all 6 regional AI responses
  const typeCounts = new Map<SourceType, number>();
  const domainCounts = new Map<
    string,
    { type: SourceType; count: number; urls: Map<string, string> }
  >();
  let totalCitations = 0;

  for (const resp of result.responses ?? []) {
    for (const cit of resp.citations ?? []) {
      totalCitations++;
      const sType = normalizeSourceType(cit.type);
      typeCounts.set(sType, (typeCounts.get(sType) ?? 0) + 1);
      const domain = (cit.domain || "unknown").toLowerCase();
      const cur = domainCounts.get(domain) ?? {
        type: sType,
        count: 0,
        urls: new Map<string, string>(),
      };
      cur.count++;
      if (cit.url && cur.urls.size < 2) {
        cur.urls.set(cit.url, cit.title?.trim() || cit.domain || cit.url);
      }
      domainCounts.set(domain, cur);
    }
  }

  const citationTypes: CitationTypeStat[] = Array.from(typeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({
      type,
      labelKo: SOURCE_TYPE_META[type].labelKo,
      count,
      share: totalCitations > 0 ? count / totalCitations : 0,
      actionHint: SOURCE_TYPE_META[type].actionHint,
    }));

  const topDomains: CitationDomainStat[] = Array.from(domainCounts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([domain, info]) => ({
      domain,
      type: info.type,
      count: info.count,
      share: totalCitations > 0 ? info.count / totalCitations : 0,
      sampleUrls: Array.from(info.urls.entries()).map(([url, title]) => ({
        url,
        title,
      })),
    }));

  const accessibleCitations = citationTypes
    .filter((c) => SOURCE_TYPE_META[c.type].accessible)
    .reduce((sum, c) => sum + c.count, 0);
  const citationOpennessPct =
    totalCitations > 0
      ? Math.round((accessibleCitations / totalCitations) * 100)
      : 50;

  // Transparent composite Entry Opportunity Score (higher = better for new shop entry)
  const entryOpportunityScore = Math.round(
    clamp(
      0.45 * (100 - hhiIndex) +
        0.35 * disagreementIndex +
        0.2 * citationOpennessPct,
      0,
      100
    )
  );

  const marketingPriorities = citationTypes.slice(0, 3).map((c) => {
    const pct = Math.round(c.share * 100);
    return `[${c.labelKo} ${pct}%] ${c.actionHint}`;
  });
  if (marketingPriorities.length === 0) {
    marketingPriorities.push(
      "인용 링크가 적은 상권입니다. 네이버 플레이스 상세 정보와 지역 블로그 후기를 우선 확보하세요."
    );
  }

  return {
    regionId: meta.regionId,
    regionSlug: meta.regionSlug,
    regionNameKo: meta.regionNameKo,
    leafKey: meta.leafKey,
    leafNameKo: meta.leafNameKo,
    questionSlug: result.question.slug,
    questionText: result.question.text,
    weekStart: result.week_start,
    windowFrom: result.cells_4w?.from_week ?? result.week_start,
    windowTo: result.cells_4w?.to_week ?? result.week_start,
    methodologyVersion: result.methodology_version,
    activeModelCount: disagreementInputs.length,
    totalEntities4w: incumbents.length,
    hhiIndex,
    top3SharePct,
    disagreementIndex,
    distinctLeadersCount,
    citationOpennessPct,
    entryOpportunityScore,
    entryGrade: classifyEntryGrade(entryOpportunityScore),
    incumbents,
    models: modelVerdicts,
    citationTypes,
    topDomains,
    totalCitations,
    marketingPriorities,
  };
}

export function compareRegions(
  regionA: RegionAnalysis,
  regionB: RegionAnalysis
): ComparisonVerdict {
  const diff = regionA.entryOpportunityScore - regionB.entryOpportunityScore;
  const absDiff = Math.abs(diff);

  let winner: "A" | "B" | "TIE";
  if (absDiff <= 2) {
    winner = "TIE";
  } else {
    winner = diff > 0 ? "A" : "B";
  }

  const fav = winner === "B" ? regionB : regionA;
  const other = winner === "B" ? regionA : regionB;

  const headline =
    winner === "TIE"
      ? `${josa(regionA.regionNameKo, "과", "와")} ${josa(regionB.regionNameKo, "은", "는")} AI 진입장벽이 팽팽합니다 (${regionA.entryOpportunityScore}점 vs ${regionB.entryOpportunityScore}점)`
      : `신규 개업 기준으로는 ${josa(fav.regionNameKo, "이", "가")} ${other.regionNameKo}보다 ${absDiff}점 더 유리합니다`;

  const reasons: string[] = [];

  if (fav.hhiIndex < other.hhiIndex) {
    reasons.push(
      `독점도 우위: ${fav.regionNameKo}의 AI 독점도(HHI ${fav.hhiIndex})가 ${other.regionNameKo}(HHI ${other.hhiIndex})보다 낮아 기존 강자 쏠림이 덜합니다 (상위 3곳 점유율 ${fav.top3SharePct}% vs ${other.top3SharePct}%).`
    );
  } else if (other.hhiIndex < fav.hhiIndex) {
    reasons.push(
      `집중도 참고: 독점도는 ${other.regionNameKo}(HHI ${other.hhiIndex})가 더 낮지만, 종합 틈새 지표에서는 ${josa(fav.regionNameKo, "이", "가")} 앞섭니다.`
    );
  }

  if (fav.disagreementIndex > other.disagreementIndex) {
    reasons.push(
      `AI 의견 분열 틈새: ${josa(fav.regionNameKo, "은", "는")} 6개 AI의 의견 분열도가 ${fav.disagreementIndex}점(1위 후보 ${fav.distinctLeadersCount}곳 분산)으로, ${other.regionNameKo}(${other.disagreementIndex}점)보다 특정 AI 1~2곳부터 먼저 뚫기 좋습니다.`
    );
  } else {
    reasons.push(
      `AI 합의 구조: 두 지역 모두 AI별 추천 편차가 존재하며, ${fav.regionNameKo}의 1위 후보는 ${fav.distinctLeadersCount}곳, ${josa(other.regionNameKo, "은", "는")} ${other.distinctLeadersCount}곳입니다.`
    );
  }

  const topChannelFav = fav.citationTypes[0];
  if (topChannelFav) {
    reasons.push(
      `출처 진입 경로: ${fav.regionNameKo}의 AI 인용 중 창업자가 직접 공략 가능한 채널 비중이 ${fav.citationOpennessPct}%이며, 최다 인용 출처는 '${topChannelFav.labelKo}'(${Math.round(topChannelFav.share * 100)}%)입니다.`
    );
  }

  const cautions: string[] = [];
  if (fav.incumbents[0] && fav.incumbents[0].inclusionRate4w >= 0.7) {
    cautions.push(
      `${fav.regionNameKo} 1위 '${fav.incumbents[0].name}'의 4주 언급률이 ${Math.round(fav.incumbents[0].inclusionRate4w * 100)}%로 높아 정면 콘셉트 충돌은 피해야 합니다.`
    );
  }
  if (fav.totalCitations < 5 || other.totalCitations < 5) {
    cautions.push(
      `일부 지역은 이번 주 인용 URL 표본이 적어(A: ${regionA.totalCitations}건, B: ${regionB.totalCitations}건) 출처 비중 해석 시 4주 언급률과 함께 보세요.`
    );
  }
  if (cautions.length === 0) {
    cautions.push(
      `GenRank.com 지수는 매주 일요일 00:00(KST) 갱신됩니다. 계약 직전 주간 변동 추이를 한 번 더 확인하세요.`
    );
  }

  return {
    winner,
    scoreGap: absDiff,
    headline,
    reasons,
    cautions,
    regionA,
    regionB,
  };
}

/**
 * Simulate a brand-new shop's predicted rank inside a region using exact GenRank v7.2 weights.
 */
export function simulateEntry(
  region: RegionAnalysis,
  targetRanksByModel: Record<string, number | null>
): SimulationOutcome {
  let score = 0;
  for (const m of region.models) {
    const rank = targetRanksByModel[m.modelId] ?? null;
    score += computeV72ModelScore(rank, m.weightPct);
  }
  const simulatedScore = Math.round(score * 10) / 10;

  const incumbents = region.incumbents;
  const beatsEntities = incumbents
    .filter((e) => simulatedScore > e.currentWeekScore)
    .map((e) => e.name);
  const higherCount = incumbents.filter(
    (e) => e.currentWeekScore >= simulatedScore
  ).length;
  const predictedRank = simulatedScore > 0 ? higherCount + 1 : incumbents.length + 1;

  const top1Score = incumbents[0]?.currentWeekScore ?? 0;
  const top3Score = incumbents[2]?.currentWeekScore ?? incumbents[incumbents.length - 1]?.currentWeekScore ?? 0;

  return {
    simulatedScore,
    predictedRank,
    totalRanked: incumbents.length + 1,
    beatsEntities,
    gapToTop1: Math.max(0, Math.round((top1Score - simulatedScore) * 10) / 10),
    gapToTop3: Math.max(0, Math.round((top3Score - simulatedScore) * 10) / 10),
  };
}

import {
  detectPlaybookDomain,
  getComplianceNote,
  getSourceMeta,
  SOURCE_LABELS_KO,
} from "./playbooks";
import type {
  CategoryCitationsResponse,
  CategoryQuestionMeta,
  CitationDomainStat,
  CitationMatrixRow,
  CitationTypeStat,
  ComparisonVerdict,
  DemandSnapshot,
  EntityScoreRow,
  HistoryAnalysis,
  HistoryEntitySeries,
  ModelSurface,
  ModelVerdictRow,
  QuestionHistoryResponse,
  QuestionResultsResponse,
  RegionAnalysis,
  RegionalSourcesResponse,
  SimulationOutcome,
  SourceType,
} from "./types";

export function normalizeWeightPct(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  return weight <= 1 ? weight * 100 : weight;
}

/**
 * GenRank.com rank-decay score formula (version-agnostic):
 * S(r, m) = [1 / (1 + log10(r))] * w_m_pct
 */
export function computeRankDecayScore(rank: number | null, weight: number): number {
  if (rank === null || !Number.isFinite(rank) || rank < 1) return 0;
  const wPct = normalizeWeightPct(weight);
  return (1 / (1 + Math.log10(rank))) * wPct;
}

/** Backwards-compatible alias */
export const computeV72ModelScore = computeRankDecayScore;

function normalizeSourceType(raw: string | null | undefined): SourceType {
  if (raw && raw in SOURCE_LABELS_KO) {
    return raw as SourceType;
  }
  return "other";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

export function josa(word: string, withB: string, withoutB: string): string {
  return `${word}${hasBatchim(word) ? withB : withoutB}`;
}

export function shortModelName(modelId: string, fullName?: string): string {
  const id = modelId.toLowerCase();
  if (id.includes("naver-ai-overview")) return "네이버 브리핑";
  if (id.includes("naver-ai-mode")) return "네이버 AI탭";
  if (id.includes("google-ai-overview")) return "구글 AI개요";
  if (id.includes("google-ai-mode")) return "구글 AI모드";
  if (id.includes("bing-copilot")) return "Bing 코파일럿";
  if (id.includes("perplexity")) return "Perplexity";
  if (id.includes("gpt") || id.includes("openai")) return "ChatGPT";
  if (id.includes("claude") || id.includes("anthropic")) return "Claude";
  if (id.includes("gemini")) return "Gemini";
  return fullName ?? modelId.split("/").pop() ?? modelId;
}

/** Pure-TS punycode label decoder for xn-- Korean domains without external deps */
function decodePunycodeLabel(input: string): string {
  if (!input.toLowerCase().startsWith("xn--")) return input;
  const encoded = input.slice(4);
  const base = 36;
  const tMin = 1;
  const tMax = 26;
  const skew = 38;
  const damp = 700;
  const initialBias = 72;
  const initialN = 128;

  const adapt = (delta: number, numPoints: number, firstTime: boolean) => {
    let d = firstTime ? Math.floor(delta / damp) : delta >> 1;
    d += Math.floor(d / numPoints);
    let k = 0;
    while (d > ((base - tMin) * tMax) >> 1) {
      d = Math.floor(d / (base - tMin));
      k += base;
    }
    return k + Math.floor(((base - tMin + 1) * d) / (d + skew));
  };

  try {
    const output: number[] = [];
    let delim = encoded.lastIndexOf("-");
    if (delim < 0) delim = 0;
    for (let j = 0; j < delim; j++) {
      output.push(encoded.charCodeAt(j));
    }
    let n = initialN;
    let i = 0;
    let bias = initialBias;
    let idx = delim > 0 ? delim + 1 : 0;

    while (idx < encoded.length) {
      const oldI = i;
      let w = 1;
      for (let k = base; ; k += base) {
        if (idx >= encoded.length) return input;
        const c = encoded.charCodeAt(idx++);
        const digit = c >= 48 && c <= 57 ? c - 22 : c >= 65 && c <= 90 ? c - 65 : c >= 97 && c <= 122 ? c - 97 : base;
        if (digit >= base) return input;
        i += digit * w;
        const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
        if (digit < t) break;
        w *= base - t;
      }
      const outLen = output.length + 1;
      bias = adapt(i - oldI, outLen, oldI === 0);
      n += Math.floor(i / outLen);
      i %= outLen;
      output.splice(i++, 0, n);
    }
    return String.fromCodePoint(...output);
  } catch {
    return input;
  }
}

export function formatDisplayDomain(domain: string): string {
  if (!domain || !domain.includes("xn--")) return domain;
  return domain
    .split(".")
    .map((label) => decodePunycodeLabel(label))
    .join(".");
}

export function isSelfCitationDomain(domain: string): boolean {
  const d = domain.toLowerCase();
  return d === "genrank.com" || d.endsWith(".genrank.com");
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
 * Standard DOJ/FTC Herfindahl-Hirschman Index (0..10000) from share array.
 * - < 1500: 분산 (unconcentrated)
 * - 1500..2500: 보통 집중 (moderately concentrated)
 * - > 2500: 고집중 (highly concentrated)
 */
export function computeClassicHhi(shares: number[]): number {
  const valid = shares.filter((s) => Number.isFinite(s) && s > 0);
  if (valid.length === 0) return 0;
  const sum = valid.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  const raw = valid.reduce((acc, s) => {
    const pct = (s / sum) * 100;
    return acc + pct * pct;
  }, 0);
  return Math.round(clamp(raw, 0, 10000));
}

export function classifyHhiBand(hhiClassic: number): RegionAnalysis["hhiBand"] {
  if (hhiClassic >= 2500) return "고집중";
  if (hhiClassic >= 1500) return "보통 집중";
  return "분산";
}

/**
 * Effective Number of Competitors (ENP = 1 / sum(s_i^2)).
 * Intuitively translates market concentration into "feels like N real competitors".
 */
export function computeEffectiveCompetitors(shares: number[]): number {
  const valid = shares.filter((s) => Number.isFinite(s) && s > 0);
  if (valid.length === 0) return 0;
  const sum = valid.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  const hhiNorm = valid.reduce((acc, s) => {
    const p = s / sum;
    return acc + p * p;
  }, 0);
  return hhiNorm > 0 ? Math.round((1 / hhiNorm) * 10) / 10 : 0;
}

/**
 * Compute AI Disagreement Index (0..100) from active model entity sets:
 * Combines distinct #1 dispersion + pairwise non-overlap (1 - Jaccard) across Top 5.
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
  const leaderDiversity = (leaders.size - 1) / (active.length - 1);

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
  return {
    disagreementIndex: Math.round(clamp((0.5 * leaderDiversity + 0.5 * avgNonOverlap) * 100, 0, 100)),
    distinctLeadersCount: leaders.size,
  };
}

/**
 * Analyze multi-week regional history (/questions/{slug}/history?weeks=12)
 * to measure true incumbent entrenchment, Top-1 streak, and Top-5 churn.
 */
export function analyzeHistory(
  history: QuestionHistoryResponse | null | undefined,
  models: ModelSurface[]
): HistoryAnalysis | null {
  if (!history || !history.points || history.points.length === 0) {
    return null;
  }

  const nameMap = new Map<string, string>();
  for (const e of history.entities ?? []) {
    nameMap.set(e.id, e.name);
  }

  const weightMap = new Map<string, number>();
  for (const m of models) {
    weightMap.set(m.model_id, m.weight);
  }

  // Filter aggregate cross-model rows (model_id === null) BEFORE deriving weeks
  const validPoints = history.points.filter((p) => Boolean(p.model_id));
  if (validPoints.length === 0) return null;

  const weeks = Array.from(new Set(validPoints.map((p) => p.week_start))).sort();
  if (weeks.length === 0) return null;

  // Per week -> per entity score & mention sum
  const weeklyTopIds: string[][] = [];
  const weeklyLeaderIds: Array<string | null> = [];
  const weeklyRankByEntity = new Map<string, Map<string, { rank: number | null; mentionShare: number }>>();

  for (const w of weeks) {
    const pts = validPoints.filter((p) => p.week_start === w);
    if (pts.length === 0) {
      weeklyLeaderIds.push(null);
      weeklyTopIds.push([]);
      continue;
    }
    const activeModelsInWeek = new Set(pts.map((p) => p.model_id)).size || 1;
    const scoreByEnt = new Map<string, number>();
    const mentionsByEnt = new Map<string, number>();

    for (const p of pts) {
      if (!p.mentioned || p.rank === null) continue;
      const wRaw = weightMap.get(p.model_id) ?? 1 / Math.max(1, activeModelsInWeek);
      scoreByEnt.set(p.entity_id, (scoreByEnt.get(p.entity_id) ?? 0) + computeV72ModelScore(p.rank, wRaw));
      mentionsByEnt.set(p.entity_id, (mentionsByEnt.get(p.entity_id) ?? 0) + 1);
    }

    const sorted = Array.from(scoreByEnt.entries()).sort((a, b) => b[1] - a[1]);
    weeklyLeaderIds.push(sorted[0]?.[0] ?? null);
    weeklyTopIds.push(sorted.slice(0, 5).map(([id]) => id));

    sorted.forEach(([entId], idx) => {
      const m = weeklyRankByEntity.get(entId) ?? new Map();
      const mentions = mentionsByEnt.get(entId) ?? 0;
      m.set(w, {
        rank: idx + 1,
        mentionShare: mentions / activeModelsInWeek,
      });
      weeklyRankByEntity.set(entId, m);
    });
  }

  // Consecutive Top-1 streak ending on the latest week
  const latestLeader = weeklyLeaderIds[weeklyLeaderIds.length - 1] ?? null;
  let top1StreakWeeks = 0;
  if (latestLeader) {
    for (let i = weeklyLeaderIds.length - 1; i >= 0; i--) {
      if (weeklyLeaderIds[i] === latestLeader) top1StreakWeeks++;
      else break;
    }
  }

  const uniqueLeadersCount = new Set(weeklyLeaderIds.filter(Boolean)).size;

  // Week-over-week Top-5 churn rate (avg % of slots replaced)
  let churnSum = 0;
  let churnTransitions = 0;
  for (let i = 1; i < weeklyTopIds.length; i++) {
    const prev = new Set(weeklyTopIds[i - 1]);
    const curr = weeklyTopIds[i];
    if (curr.length === 0) continue;
    const replaced = curr.filter((id) => !prev.has(id)).length;
    churnSum += replaced / curr.length;
    churnTransitions++;
  }
  const top5TurnoverPct =
    churnTransitions > 0 ? Math.round(clamp((churnSum / churnTransitions) * 100, 0, 100)) : 0;

  // Latest Top-5 entities that weren't in Top-5 during the earliest measured half
  // Require >= 4 measured weeks before calling an entity a "new entrant"
  const earlyTop5 = new Set<string>();
  const canFlagNewEntrants = weeks.length >= 4;
  const earlyCut = Math.max(1, Math.floor(weeks.length / 2));
  for (let i = 0; i < earlyCut; i++) {
    weeklyTopIds[i].forEach((id) => earlyTop5.add(id));
  }
  const latestTop5 = weeklyTopIds[weeklyTopIds.length - 1] ?? [];
  const newEntrantsTop5Count = canFlagNewEntrants
    ? latestTop5.filter((id) => !earlyTop5.has(id)).length
    : 0;

  // Track Top 5 entities from latest week (plus latest #1 if missing)
  const trackedIds = Array.from(new Set(latestTop5)).slice(0, 5);
  const series: HistoryEntitySeries[] = trackedIds.map((id) => {
    const rec = weeklyRankByEntity.get(id);
    const weekEntries = weeks.map((w) => {
      const cell = rec?.get(w);
      return {
        weekStart: w,
        rank: cell?.rank ?? null,
        mentionShare: cell?.mentionShare ?? 0,
      };
    });
    const ranked = weekEntries.map((x) => x.rank).filter((r): r is number => r !== null);
    let streak = 0;
    for (let i = weekEntries.length - 1; i >= 0; i--) {
      if (weekEntries[i].rank === 1) streak++;
      else break;
    }
    return {
      entityId: id,
      name: nameMap.get(id) ?? id,
      weeks: weekEntries,
      streakAtTop1: streak,
      bestRank: ranked.length > 0 ? Math.min(...ranked) : 99,
      latestRank: weekEntries[weekEntries.length - 1]?.rank ?? null,
      isNewEntrant: canFlagNewEntrants && !earlyTop5.has(id),
    };
  });

  return {
    weeks,
    top1StreakWeeks,
    top1CurrentName: latestLeader ? nameMap.get(latestLeader) ?? latestLeader : null,
    uniqueLeadersCount,
    top5TurnoverPct,
    newEntrantsTop5Count,
    series,
  };
}

/**
 * Compute national regional citation averages per source type (0..100%)
 * from GET /sources?language=ko&scope=regional using pooled responses / answers.
 */
export function computeRegionalSourceAverages(
  sourcesRes: RegionalSourcesResponse | null | undefined
): Partial<Record<SourceType, number>> {
  const out: Partial<Record<SourceType, number>> = {};
  if (!sourcesRes?.types || sourcesRes.types.length === 0) return out;
  for (const row of sourcesRes.types) {
    const sType = normalizeSourceType(row.type);
    let sumResponses = 0;
    let sumAnswers = 0;
    for (const bm of row.by_model ?? []) {
      sumResponses += bm.responses ?? 0;
      sumAnswers += bm.answers ?? 0;
    }
    if (sumAnswers > 0) {
      out[sType] = Math.round((sumResponses / sumAnswers) * 100);
    }
  }
  return out;
}

/**
 * Build per-AI source dependency matrix from /categories/{leaf}/citations
 * strictly following GenRank's responses/answers specification (docs.md).
 */
export function buildCitationMatrix(
  citationsRes: CategoryCitationsResponse | null | undefined,
  models: ModelSurface[],
  domain: ReturnType<typeof detectPlaybookDomain>,
  nationalAvgByType?: Partial<Record<SourceType, number>>
): CitationMatrixRow[] {
  if (!citationsRes?.types || citationsRes.types.length === 0) return [];

  const modelOrder = models.map((m) => m.model_id);
  const rows: CitationMatrixRow[] = [];

  for (const row of citationsRes.types) {
    const sType = normalizeSourceType(row.type);
    const byModelMap = new Map(row.by_model.map((bm) => [bm.model_id, bm]));
    const orderedIds = modelOrder.length > 0 ? modelOrder : row.by_model.map((bm) => bm.model_id);

    let sumResponses = 0;
    let sumAnswers = 0;
    const cells = orderedIds.map((mid) => {
      const bm = byModelMap.get(mid);
      const responses = bm?.responses ?? 0;
      const answers = bm?.answers ?? 0;
      sumResponses += responses;
      sumAnswers += answers;
      return {
        modelId: mid,
        modelShort: shortModelName(mid),
        responses,
        answers,
        sharePct: answers > 0 ? Math.round((responses / answers) * 100) : 0,
      };
    });

    if (sumResponses === 0) continue;

    const totalSharePct = sumAnswers > 0 ? Math.round((sumResponses / sumAnswers) * 100) : 0;
    const natAvg = nationalAvgByType?.[sType];
    rows.push({
      type: sType,
      labelKo: getSourceMeta(sType, domain).labelKo,
      totalSharePct,
      nationalAvgPct: typeof natAvg === "number" ? natAvg : null,
      deltaVsNationalPct: typeof natAvg === "number" ? totalSharePct - natAvg : null,
      cells,
    });
  }

  return rows.sort((a, b) => b.totalSharePct - a.totalSharePct);
}

function extractDemandSnapshot(qMeta: CategoryQuestionMeta | null | undefined): DemandSnapshot | null {
  if (!qMeta) return null;
  return {
    rankScore: qMeta.rank?.score ?? null,
    naverPc: qMeta.signals?.naver_pc ?? null,
    naverMobile: qMeta.signals?.naver_mobile ?? null,
    google: qMeta.signals?.google ?? null,
    published: qMeta.gate?.published ?? true,
    weeksMeasured: qMeta.weeks_measured ?? null,
    modelsAgreeing: qMeta.gate?.models_agreeing ?? null,
    firstMeasuredWeek: qMeta.first_measured_week ?? null,
  };
}

/**
 * Calibrated grading across real Korean regional spread (no inflated "everything is 95점 진입 유망").
 */
function classifyEntryGrade(score: number): RegionAnalysis["entryGrade"] {
  if (score >= 65) return "틈새 뚜렷";
  if (score >= 50) return "선별 진입";
  if (score >= 35) return "경쟁 치열";
  return "고착 철옹성";
}

export function classifyMarketQuadrant(
  entrenchmentScore: number,
  rankScore: number | null
): RegionAnalysis["marketQuadrant"] {
  if (rankScore === null) return "수요 미측정·참고";
  const highDemand = rankScore >= 40;
  const lowEntrench = entrenchmentScore < 50;
  if (highDemand && lowEntrench) return "고수요·고분산 격전지";
  if (highDemand && !lowEntrench) return "고수요·고착 격전지";
  if (!highDemand && lowEntrench) return "저수요·저고착 니치";
  return "저수요·고착 주의";
}

export function analyzeRegion(
  result: QuestionResultsResponse,
  meta: {
    regionId: string;
    regionSlug: string;
    regionNameKo: string;
    leafKey: string;
    leafNameKo: string;
  },
  extra?: {
    history?: QuestionHistoryResponse | null;
    questionMeta?: CategoryQuestionMeta | null;
    /** Force history off in scoring formula when the paired region lacks history (apples-to-apples) */
    disableHistoryInScore?: boolean;
  }
): RegionAnalysis {
  const playbookDomain = detectPlaybookDomain(meta.leafKey, meta.leafNameKo);
  const complianceNote = getComplianceNote(playbookDomain);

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

  // 1. Per-model verdicts + current-week rank-decay score (do NOT truncate before 4w fallback)
  const currentScoreByEntity = new Map<string, number>();
  const modelRanksByEntity = new Map<string, Record<string, number | null>>();
  const modelVerdicts: ModelVerdictRow[] = [];
  const fullEntitiesByModel = new Map<string, Array<{ id: string; rank: number }>>();
  const disagreementInputs: Array<{ top1Id: string | null; topIds: string[] }> = [];

  const responsesByModel = new Map((result.responses ?? []).map((r) => [r.model_id, r]));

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
    fullEntitiesByModel.set(
      model.model_id,
      sortedEntities.map((e) => ({ id: e.id, rank: e.rank }))
    );

    if (resp && resp.status === "ok" && sortedEntities.length > 0) {
      disagreementInputs.push({
        top1Id: sortedEntities[0]?.id ?? null,
        topIds: sortedEntities.map((e) => e.id),
      });
      for (const ent of sortedEntities) {
        const pts = computeV72ModelScore(ent.rank, model.weight);
        currentScoreByEntity.set(ent.id, (currentScoreByEntity.get(ent.id) ?? 0) + pts);
        const rec = modelRanksByEntity.get(ent.id) ?? {};
        rec[model.model_id] = ent.rank;
        modelRanksByEntity.set(ent.id, rec);
      }
    }

    const isSerp =
      model.collection === "serp" || model.model_id.toLowerCase().startsWith("serpapi/");

    modelVerdicts.push({
      modelId: model.model_id,
      name: model.name,
      rawWeight: model.weight,
      weightPct,
      collection: isSerp ? "serp" : "api",
      status: resp?.status ?? "empty",
      topEntities: sortedEntities.slice(0, 6),
      citationCount: resp?.citations?.length ?? 0,
      responseExcerpt: resp?.response_text ? makeExcerpt(resp.response_text) : "",
      responseText: resp?.response_text ?? "",
      citations: resp?.citations ?? [],
    });
  }

  // 2. 4-week cells aggregation (full-list fallback if cells_4w absent)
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
      const allEnts = fullEntitiesByModel.get(mv.modelId) ?? [];
      for (const ent of allEnts) {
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

  const entityIds = new Set<string>([...currentScoreByEntity.keys(), ...entity4w.keys()]);

  const rawRows: Omit<EntityScoreRow, "rank" | "rank4w">[] = [];
  for (const id of entityIds) {
    const info = entityNameMap.get(id) ?? { id, slug: id, name: id };
    const stats = entity4w.get(id);
    const currentWeekScore = Math.round((currentScoreByEntity.get(id) ?? 0) * 10) / 10;
    const weightedShare4w =
      totalWeightedMentions > 0 && stats ? stats.weightedMentions / totalWeightedMentions : 0;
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

  // Assign TRUE 4-week rank independently
  const sortedBy4w = [...rawRows].sort(
    (a, b) => b.weightedShare4w - a.weightedShare4w || b.mentions4w - a.mentions4w
  );
  const rank4wMap = new Map<string, number>();
  sortedBy4w.forEach((row, idx) => rank4wMap.set(row.id, idx + 1));

  // Display incumbents sorted by current week score (for 1-week simulation comparison)
  const incumbents: EntityScoreRow[] = [...rawRows]
    .sort((a, b) => {
      if (b.currentWeekScore !== a.currentWeekScore) return b.currentWeekScore - a.currentWeekScore;
      if (b.weightedShare4w !== a.weightedShare4w) return b.weightedShare4w - a.weightedShare4w;
      return b.mentions4w - a.mentions4w;
    })
    .map((row, idx) => ({
      ...row,
      rank: idx + 1,
      rank4w: rank4wMap.get(row.id) ?? idx + 1,
    }));

  // Compute DOJ/FTC classic HHI, ENP, and TRUE 4-week CR3 using 4-week sorted shares
  const shares4w = sortedBy4w
    .map((e) => (e.weightedShare4w > 0 ? e.weightedShare4w : e.currentWeekScore))
    .filter((v) => v > 0);
  const hhiClassic = computeClassicHhi(shares4w);
  const hhiBand = classifyHhiBand(hhiClassic);
  const effectiveCompetitors = computeEffectiveCompetitors(shares4w);
  const shareTotal = shares4w.reduce((a, b) => a + b, 0);
  const top3SharePct =
    shareTotal > 0
      ? Math.round((shares4w.slice(0, 3).reduce((a, b) => a + b, 0) / shareTotal) * 100)
      : 0;
  const top1InclusionPct = sortedBy4w[0]
    ? Math.round(sortedBy4w[0].inclusionRate4w * 100)
    : 0;

  const { disagreementIndex, distinctLeadersCount } = computeAiDisagreement(disagreementInputs);

  // 3. Citations using DISTINCT responses-per-model specification (GenRank docs.md)
  const answeredResponses = (result.responses ?? []).filter((r) => r.status === "ok");
  const totalAnsweredModels = answeredResponses.length;
  const typeResponseSets = new Map<SourceType, Set<string>>();
  const domainCounts = new Map<
    string,
    { type: SourceType; count: number; urls: Map<string, string> }
  >();
  let totalCitations = 0;
  let accessibleAnswers = 0;

  for (const resp of answeredResponses) {
    const seenUrlsInAnswer = new Set<string>();
    const typesInAnswer = new Set<SourceType>();
    for (const cit of resp.citations ?? []) {
      const urlKey = cit.url?.trim() || `${cit.domain}`;
      if (seenUrlsInAnswer.has(urlKey)) continue;
      seenUrlsInAnswer.add(urlKey);
      totalCitations++;

      const sType = normalizeSourceType(cit.type);
      typesInAnswer.add(sType);
      const set = typeResponseSets.get(sType) ?? new Set<string>();
      set.add(resp.model_id);
      typeResponseSets.set(sType, set);

      const domainKey = (cit.domain || "unknown").toLowerCase();
      const cur = domainCounts.get(domainKey) ?? {
        type: sType,
        count: 0,
        urls: new Map<string, string>(),
      };
      cur.count++;
      if (cit.url && cur.urls.size < 2) {
        cur.urls.set(cit.url, cit.title?.trim() || cit.domain || cit.url);
      }
      domainCounts.set(domainKey, cur);
    }

    const hasAccessible = Array.from(typesInAnswer).some((t) => SOURCE_LABELS_KO[t].accessible);
    if (hasAccessible) accessibleAnswers++;
  }

  const citationTypes: CitationTypeStat[] = Array.from(typeResponseSets.entries())
    .sort((a, b) => b[1].size - a[1].size)
    .map(([type, modelSet]) => {
      const info = getSourceMeta(type, playbookDomain);
      return {
        type,
        labelKo: info.labelKo,
        responsesWithType: modelSet.size,
        totalAnswers: totalAnsweredModels,
        share: totalAnsweredModels > 0 ? modelSet.size / totalAnsweredModels : 0,
        actionHint: info.actionHint,
        accessible: info.accessible,
      };
    });

  const topDomains: CitationDomainStat[] = Array.from(domainCounts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([domainKey, info]) => ({
      domain: domainKey,
      type: info.type,
      count: info.count,
      share: totalCitations > 0 ? info.count / totalCitations : 0,
      sampleUrls: Array.from(info.urls.entries()).map(([url, title]) => ({
        url,
        title,
      })),
    }));

  // Distinct answers citing genuinely founder-controlled channels (excluding other/media/reference/public)
  const citationOpennessPct =
    totalAnsweredModels > 0
      ? Math.round((accessibleAnswers / totalAnsweredModels) * 100)
      : 0;

  // 4. Multi-week history analysis (optional enrichment)
  const history = analyzeHistory(extra?.history ?? null, orderedModels);
  const demand = extractDemandSnapshot(extra?.questionMeta ?? null);
  const useHistory = Boolean(history && history.weeks.length > 0 && !extra?.disableHistoryInScore);

  // 5. Transparent, calibrated Entrenchment & AI Recommendation Gap Score (0..100)
  // Entrenchment combines:
  // - CR3 relative to 50% high-concentration mark
  // - Top-1 4-week mention rate (how relentlessly AI keeps naming #1)
  // - Multi-week Top-1 streak ratio (ONLY when both regions have history for apples-to-apples comparison)
  const cr3Norm = clamp((top3SharePct / 50) * 100, 0, 100);
  const top1LockNorm = clamp(top1InclusionPct, 0, 100);
  const streakNorm = useHistory && history
    ? clamp((history.top1StreakWeeks / history.weeks.length) * 100, 0, 100)
    : top1LockNorm;

  const entrenchmentScore = Math.round(
    clamp(0.4 * cr3Norm + 0.35 * top1LockNorm + 0.25 * streakNorm, 0, 100)
  );

  // Relative AI Recommendation Gap Score (exact formula displayed in UI!)
  // = 0.50 * (100 - entrenchmentScore) + 0.35 * disagreementIndex + 0.15 * volatilityFactor
  const volatilityFactor = useHistory && history
    ? clamp(0.6 * history.top5TurnoverPct + 0.4 * (100 - streakNorm), 0, 100)
    : citationOpennessPct;
  const entryGapScore = Math.round(
    clamp(
      0.5 * (100 - entrenchmentScore) + 0.35 * disagreementIndex + 0.15 * volatilityFactor,
      0,
      100
    )
  );
  // Strict 0..100 rankScore ONLY (avoid mixing incompatible raw search scales)
  const marketQuadrant = classifyMarketQuadrant(entrenchmentScore, demand?.rankScore ?? null);

  const marketingPriorities = citationTypes.slice(0, 3).map((c) => {
    const pct = Math.round(c.share * 100);
    return `[${c.labelKo} · 응답 ${c.responsesWithType}/${c.totalAnswers} (${pct}%)] ${c.actionHint}`;
  });
  if (marketingPriorities.length === 0) {
    marketingPriorities.push(
      `인용 URL이 부족한 상권입니다. ${getSourceMeta("directory", playbookDomain).actionHint}`
    );
  }

  return {
    regionId: meta.regionId,
    regionSlug: meta.regionSlug,
    regionNameKo: meta.regionNameKo,
    leafKey: meta.leafKey,
    leafNameKo: meta.leafNameKo,
    playbookDomain,
    questionSlug: result.question.slug,
    questionText: result.question.text,
    questionStatus: result.question.status ?? "active",
    replacedBy: result.question.replaced_by ?? null,
    weekStart: result.week_start,
    windowFrom: result.cells_4w?.from_week ?? result.week_start,
    windowTo: result.cells_4w?.to_week ?? result.week_start,
    methodologyVersion: result.methodology_version,
    activeModelCount: disagreementInputs.length,
    totalModelCount: orderedModels.length,
    totalEntities4w: incumbents.length,
    hhiClassic,
    hhiBand,
    effectiveCompetitors,
    top3SharePct,
    top1InclusionPct,
    disagreementIndex,
    distinctLeadersCount,
    citationOpennessPct,
    entrenchmentScore,
    entryGapScore,
    entryGrade: classifyEntryGrade(entryGapScore),
    marketQuadrant,
    usedHistoryInScore: useHistory,
    incumbents,
    models: modelVerdicts,
    citationTypes,
    topDomains,
    totalCitations,
    totalAnsweredModels,
    marketingPriorities,
    complianceNote,
    history,
    demand,
  };
}

export function compareRegions(
  regionA: RegionAnalysis,
  regionB: RegionAnalysis
): ComparisonVerdict {
  const diff = regionA.entryGapScore - regionB.entryGapScore;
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
      ? `${josa(regionA.regionNameKo, "과", "와")} ${josa(regionB.regionNameKo, "은", "는")} AI 추천 빈자리가 비슷합니다 (${regionA.entryGapScore}점 vs ${regionB.entryGapScore}점)`
      : `AI 추천 틈새 기준으로는 ${josa(fav.regionNameKo, "이", "가")} ${other.regionNameKo}보다 ${absDiff}점 넓습니다`;

  const reasons: string[] = [];

  if (fav.entrenchmentScore < other.entrenchmentScore) {
    reasons.push(
      `고착도 차이: ${josa(fav.regionNameKo, "은", "는")} 기존 강자 고착도가 ${fav.entrenchmentScore}점(4주 CR3 ${fav.top3SharePct}%, 1위 언급률 ${fav.top1InclusionPct}%)으로, ${other.regionNameKo}(${other.entrenchmentScore}점 · CR3 ${other.top3SharePct}%)보다 덜 굳어 있습니다.`
    );
  } else if (other.entrenchmentScore < fav.entrenchmentScore) {
    reasons.push(
      `고착도 참고: 4주 상위 3곳 점유율은 ${other.regionNameKo}(${other.top3SharePct}%)가 더 낮지만, AI 분열·변동성 지표에서 ${josa(fav.regionNameKo, "이", "가")} 앞섭니다.`
    );
  }

  if (fav.disagreementIndex > other.disagreementIndex) {
    reasons.push(
      `AI 분열 틈새: ${josa(fav.regionNameKo, "은", "는")} 활성 ${fav.activeModelCount}개 AI의 의견 분열도가 ${fav.disagreementIndex}점(1위 후보 ${fav.distinctLeadersCount}곳)으로 ${other.regionNameKo}(${other.disagreementIndex}점)보다 특정 채널 공략 여지가 큽니다.`
    );
  } else {
    reasons.push(
      `AI 합의 구조: 두 지역 모두 AI별 추천 편차가 있으며, ${fav.regionNameKo} 1위 후보는 ${fav.distinctLeadersCount}곳, ${josa(other.regionNameKo, "은", "는")} ${other.distinctLeadersCount}곳입니다.`
    );
  }

  if (fav.history && other.history) {
    reasons.push(
      `최근 ${fav.history.weeks.length}주 변동성: ${fav.regionNameKo} 1위 연속 유지 ${fav.history.top1StreakWeeks}주(상위 5곳 교체율 ${fav.history.top5TurnoverPct}%) vs ${other.regionNameKo} 1위 연속 유지 ${other.history.top1StreakWeeks}주(교체율 ${other.history.top5TurnoverPct}%).`
    );
  }

  const topChannelFav = fav.citationTypes[0];
  if (topChannelFav) {
    reasons.push(
      `최다 인용 출처: ${fav.regionNameKo}에서는 '${topChannelFav.labelKo}'가 응답 ${topChannelFav.responsesWithType}/${topChannelFav.totalAnswers}건(${Math.round(topChannelFav.share * 100)}%)에서 인용되었습니다.`
    );
  }

  const cautions: string[] = [];
  if (fav.complianceNote) {
    cautions.push(fav.complianceNote);
  }
  if (fav.incumbents[0] && fav.incumbents[0].inclusionRate4w >= 0.7) {
    cautions.push(
      `${fav.regionNameKo} 1위 '${fav.incumbents[0].name}'의 4주 언급률이 ${Math.round(fav.incumbents[0].inclusionRate4w * 100)}%로 높아 정면 콘셉트 충돌은 피하세요.`
    );
  }
  if (fav.totalCitations < 5 || other.totalCitations < 5) {
    cautions.push(
      `일부 지역은 이번 주 인용 URL 표본이 적어(A: ${regionA.totalCitations}건, B: ${regionB.totalCitations}건) 출처 비중 해석 시 주의가 필요합니다.`
    );
  }
  cautions.push(
    "본 점수는 AI 추천 데이터 기반의 상대 틈새 지표이며, 임대료·권리금·유동인구·실제 매출은 별도 현장 실사가 필수입니다."
  );

  const dataSkewWarnings: string[] = [];
  if (regionA.weekStart !== regionB.weekStart) {
    dataSkewWarnings.push(
      `측정 주차가 서로 다릅니다 (A: ${regionA.weekStart} vs B: ${regionB.weekStart}).`
    );
  }
  if (regionA.methodologyVersion !== regionB.methodologyVersion) {
    dataSkewWarnings.push(
      `방법론 버전이 서로 다릅니다 (A: v${regionA.methodologyVersion} vs B: v${regionB.methodologyVersion}).`
    );
  }
  if (regionA.questionStatus === "retired" || regionB.questionStatus === "retired") {
    dataSkewWarnings.push("종료(retired)된 질문 데이터가 포함되어 있습니다. 대체 질문을 확인하세요.");
  }
  if (regionA.demand?.published === false || regionB.demand?.published === false) {
    dataSkewWarnings.push("표본 부족으로 공식 게시 게이트(publish gate) 미만인 지역이 포함되어 있습니다.");
  }
  if (regionA.usedHistoryInScore !== regionB.usedHistoryInScore) {
    dataSkewWarnings.push(
      "두 지역의 시계열 이력 보유 여부가 달라 공정 비교를 위해 시계열 보정을 동일 기준으로 맞췄습니다."
    );
  }
  const earliestHist = regionA.history?.weeks[0] ?? regionB.history?.weeks[0];
  if (earliestHist && earliestHist < "2026-12-06") {
    dataSkewWarnings.push(
      `일부 과거 주차(${earliestHist}~)는 패널 개편 이전 측정치를 포함할 수 있어 장기 추이는 참고용으로 해석하세요.`
    );
  }

  const topChannelTakeaway = fav.citationTypes[0]?.labelKo ?? "지도·플레이스";
  const favObjSuffix = josa(fav.regionNameKo, "을", "를").slice(fav.regionNameKo.length);
  const takeaway =
    winner === "TIE"
      ? `결론: AI 추천 여건은 비슷합니다(${regionA.marketQuadrant} vs ${regionB.marketQuadrant}). 권리금·임대료 조건이 유리한 쪽을 고르고 '${topChannelTakeaway}' 중심으로 선점하세요.`
      : `결론: ${fav.regionNameKo}(${fav.marketQuadrant})${favObjSuffix} 우선 검토하되, 1위(${fav.incumbents[0]?.name ?? "기존 강자"})와 겹치지 않는 콘셉트로 '${topChannelTakeaway}'부터 공략하세요.`;

  return {
    winner,
    scoreGap: absDiff,
    headline,
    takeaway,
    reasons,
    cautions,
    dataSkewWarnings,
    regionA,
    regionB,
  };
}

/**
 * Simulate a brand-new shop's predicted 1-week panel rank using exact raw GenRank weights.
 * Properly handles exact ties (strictly > for higherCount, reports isTiedRank & tiedEntities).
 */
export function simulateEntry(
  region: RegionAnalysis,
  targetRanksByModel: Record<string, number | null>
): SimulationOutcome {
  let score = 0;
  for (const m of region.models) {
    const rank = targetRanksByModel[m.modelId] ?? null;
    score += computeV72ModelScore(rank, m.rawWeight ?? m.weightPct);
  }
  const simulatedScore = Math.round(score * 10) / 10;

  const incumbents = region.incumbents;
  const eps = 0.05;
  const strictlyHigher = incumbents.filter((e) => e.currentWeekScore > simulatedScore + eps);
  const tiedEntities = incumbents
    .filter((e) => Math.abs(e.currentWeekScore - simulatedScore) <= eps)
    .map((e) => e.name);
  const beatsEntities = incumbents
    .filter((e) => simulatedScore > e.currentWeekScore + eps)
    .map((e) => e.name);

  const predictedRank = simulatedScore > 0 ? strictlyHigher.length + 1 : incumbents.length + 1;
  const isTiedRank = simulatedScore > 0 && tiedEntities.length > 0;

  const top1Score = incumbents[0]?.currentWeekScore ?? 0;
  const top3Score =
    incumbents[2]?.currentWeekScore ?? incumbents[incumbents.length - 1]?.currentWeekScore ?? 0;

  return {
    simulatedScore,
    predictedRank,
    isTiedRank,
    totalRanked: incumbents.length + 1,
    beatsEntities,
    tiedEntities,
    gapToTop1: Math.max(0, Math.round((top1Score - simulatedScore) * 10) / 10),
    gapToTop3: Math.max(0, Math.round((top3Score - simulatedScore) * 10) / 10),
    isAtLeastTop1: simulatedScore > 0 && predictedRank === 1,
    isAtLeastTop3: simulatedScore > 0 && predictedRank <= 3,
  };
}

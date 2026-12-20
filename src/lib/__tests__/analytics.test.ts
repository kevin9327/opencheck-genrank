import { describe, expect, it } from "vitest";
import {
  analyzeHistory,
  analyzeRegion,
  buildCitationMatrix,
  classifyHhiBand,
  classifyMarketQuadrant,
  compareRegions,
  computeAiDisagreement,
  computeClassicHhi,
  computeEffectiveCompetitors,
  computeRankDecayScore,
  computeRegionalSourceAverages,
  formatDisplayDomain,
  isSelfCitationDomain,
  shortModelName,
  simulateEntry,
} from "../analytics";
import { detectPlaybookDomain, getComplianceNote, getSourceMeta } from "../playbooks";
import type {
  CategoryCitationsResponse,
  ModelSurface,
  QuestionHistoryResponse,
  QuestionResultsResponse,
} from "../types";

const BASE_MODELS: ModelSurface[] = [
  { model_id: "serpapi/naver-ai-overview", name: "네이버 AI 브리핑", weight: 0.33, collection: "serp" },
  { model_id: "openai/gpt-5", name: "ChatGPT", weight: 0.18, collection: "api" },
  { model_id: "anthropic/claude", name: "Claude", weight: 0.13, collection: "api" },
  { model_id: "serpapi/google-ai-overview", name: "구글 AI 개요", weight: 0.13, collection: "serp" },
  { model_id: "google/gemini", name: "Gemini", weight: 0.12, collection: "api" },
  { model_id: "serpapi/naver-ai-mode", name: "네이버 AI탭", weight: 0.11, collection: "serp" },
];

function makeSampleResponse(opts: {
  regionSlug: string;
  monopolized: boolean;
  leafKey?: string;
  weekStart?: string;
  methodologyVersion?: string;
  status?: "active" | "retired";
  includeCitations?: boolean;
}): QuestionResultsResponse {
  const leafKey = opts.leafKey ?? "places-cafes";
  const includeCitations = opts.includeCitations ?? true;

  const responses = BASE_MODELS.map((m, idx) => {
    const entities = opts.monopolized
      ? [
          { id: "shop-1", slug: "shop-1", name: "독점강자", rank: 1 },
          { id: "shop-2", slug: "shop-2", name: "이등가게", rank: 2 },
        ]
      : [
          { id: `shop-${idx + 1}`, slug: `shop-${idx + 1}`, name: `로컬매장${idx + 1}`, rank: 1 },
          {
            id: `shop-${((idx + 1) % 6) + 1}`,
            slug: `shop-${((idx + 1) % 6) + 1}`,
            name: `로컬매장${((idx + 1) % 6) + 1}`,
            rank: 2,
          },
          {
            id: `shop-${((idx + 2) % 6) + 1}`,
            slug: `shop-${((idx + 2) % 6) + 1}`,
            name: `로컬매장${((idx + 2) % 6) + 1}`,
            rank: 3,
          },
        ];

    const citations = !includeCitations
      ? []
      : opts.monopolized
        ? [
            { url: "https://news.example.com/a", domain: "news.example.com", title: "기사1", type: "media" },
            { url: "https://news.example.com/b", domain: "news.example.com", title: "기사2", type: "media" },
            { url: "https://unknown.example.org/x", domain: "unknown.example.org", title: "기타", type: "other" },
          ]
        : [
            { url: "https://blog.naver.com/post1", domain: "blog.naver.com", title: "동네 후기", type: "portal" },
            { url: "https://map.naver.com/p1", domain: "map.naver.com", title: "플레이스", type: "directory" },
          ];

    return {
      model_id: m.model_id,
      response_text: `## 추천\n**${entities[0].name}** 추천합니다. https://example.com`,
      entities,
      citations,
      status: "ok" as const,
    };
  });

  const cells = opts.monopolized
    ? BASE_MODELS.flatMap((m) => [
        { entity_id: "shop-1", model_id: m.model_id, mentions: 4, trials: 4, mean_rank: 1 },
        { entity_id: "shop-2", model_id: m.model_id, mentions: 3, trials: 4, mean_rank: 2 },
      ])
    : [1, 2, 3, 4, 5, 6].flatMap((n) =>
        BASE_MODELS.map((m, mi) => ({
          entity_id: `shop-${n}`,
          model_id: m.model_id,
          mentions: mi === n - 1 ? 2 : 1,
          trials: 4,
          mean_rank: ((n + mi) % 5) + 1,
        }))
      );

  return {
    question: {
      id: `q-${opts.regionSlug}`,
      slug: `${leafKey}--${opts.regionSlug}`,
      text: `${opts.regionSlug} 추천`,
      status: opts.status ?? "active",
      region_id: opts.regionSlug,
    },
    week_start: opts.weekStart ?? "2026-12-20",
    methodology_version: opts.methodologyVersion ?? "7.2",
    models: BASE_MODELS,
    responses,
    entities: opts.monopolized
      ? [
          { id: "shop-1", slug: "shop-1", name: "독점강자" },
          { id: "shop-2", slug: "shop-2", name: "이등가게" },
        ]
      : [1, 2, 3, 4, 5, 6].map((n) => ({
          id: `shop-${n}`,
          slug: `shop-${n}`,
          name: `로컬매장${n}`,
        })),
    cells_4w: {
      from_week: "2026-11-29",
      to_week: "2026-12-20",
      cells,
    },
  };
}

function makeLockedHistory(): QuestionHistoryResponse {
  const weeks = ["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"];
  return {
    question: { slug: "places-dentists--gangnam", status: "active" },
    entities: [
      { id: "shop-1", slug: "shop-1", name: "독점강자" },
      { id: "shop-2", slug: "shop-2", name: "이등가게" },
    ],
    points: weeks.flatMap((w) =>
      BASE_MODELS.flatMap((m) => [
        { week_start: w, entity_id: "shop-1", model_id: m.model_id, mentioned: true, rank: 1 },
        { week_start: w, entity_id: "shop-2", model_id: m.model_id, mentioned: true, rank: 2 },
      ])
    ),
  };
}

function makeVolatileHistory(): QuestionHistoryResponse {
  const weeks = ["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"];
  const ids = ["shop-1", "shop-2", "shop-3", "shop-4", "shop-5", "shop-6", "new-7"];
  return {
    question: { slug: "places-dentists--mapo", status: "active" },
    entities: ids.map((id) => ({ id, slug: id, name: id === "new-7" ? "신규강자" : id })),
    points: weeks.flatMap((w, wi) => {
      const winner = wi < 3 ? `shop-${(wi % 3) + 1}` : wi === 5 ? "new-7" : `shop-${(wi % 2) + 4}`;
      return BASE_MODELS.flatMap((m) => [
        { week_start: w, entity_id: winner, model_id: m.model_id, mentioned: true, rank: 1 },
        {
          week_start: w,
          entity_id: wi === 5 ? "shop-6" : `shop-${((wi + 2) % 6) + 1}`,
          model_id: m.model_id,
          mentioned: true,
          rank: 2,
        },
      ]);
    }),
  };
}

describe("GenRank v7.2 OpenCheck v2 analytics engine", () => {
  it("computes exact rank-decay scores (version-agnostic)", () => {
    expect(computeRankDecayScore(1, 0.33)).toBeCloseTo(33.0, 4);
    expect(computeRankDecayScore(2, 0.33)).toBeCloseTo(33 / (1 + Math.log10(2)), 4);
    expect(computeRankDecayScore(10, 0.25)).toBeCloseTo(12.5, 4);
    expect(computeRankDecayScore(null, 0.33)).toBe(0);
  });

  it("classifies 2-axis market quadrant (strict 40/50 alignment), decodes punycode, detects self-citations, and formats retired models", () => {
    expect(classifyMarketQuadrant(38, 98.65)).toBe("고수요·고분산 격전지");
    expect(classifyMarketQuadrant(56, 14.86)).toBe("저수요·고착 주의");
    expect(classifyMarketQuadrant(65, 15)).toBe("저수요·고착 주의");
    expect(classifyMarketQuadrant(35, 15)).toBe("저수요·저고착 니치");
    expect(classifyMarketQuadrant(50, 47.3)).toBe("고수요·고착 격전지");
    expect(classifyMarketQuadrant(40, null)).toBe("수요 미측정·참고");

    expect(isSelfCitationDomain("genrank.com")).toBe(true);
    expect(isSelfCitationDomain("www.genrank.com")).toBe(true);
    expect(isSelfCitationDomain("blog.naver.com")).toBe(false);

    expect(shortModelName("serpapi/bing-copilot")).toBe("Bing 코파일럿");
    expect(shortModelName("serpapi/google-ai-mode")).toBe("구글 AI모드");
    expect(formatDisplayDomain("xn--939a4q91gu26b.kr")).toBe("강남치과.kr");
  });

  it("ignores null model_id aggregate weeks before flagging new entrants in analyzeHistory", () => {
    const base = makeVolatileHistory();
    const withNullWeeks: QuestionHistoryResponse = {
      ...base,
      points: [
        { week_start: "2026-10-04", entity_id: "shop-1", model_id: null as unknown as string, mentioned: true, rank: 1 },
        { week_start: "2026-10-11", entity_id: "shop-1", model_id: null as unknown as string, mentioned: true, rank: 1 },
        ...base.points.filter((p) => p.week_start >= "2026-11-29"),
      ],
    };
    const res = analyzeHistory(withNullWeeks, BASE_MODELS);
    expect(res).not.toBeNull();
    // Only 2 valid non-null weeks remain (2026-11-29, 2026-12-06) -> < 4 => no false new-entrant flags
    expect(res!.weeks).toEqual(["2026-11-29", "2026-12-06"]);
    expect(res!.newEntrantsTop5Count).toBe(0);
  });

  it("computes standard DOJ/FTC classic HHI (0..10000), bands, and ENP", () => {
    expect(computeClassicHhi([1])).toBe(10000);
    expect(classifyHhiBand(10000)).toBe("고집중");
    expect(computeClassicHhi([0.25, 0.25, 0.25, 0.25])).toBe(2500);
    expect(classifyHhiBand(2500)).toBe("고집중");
    expect(classifyHhiBand(1800)).toBe("보통 집중");
    expect(computeClassicHhi([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1])).toBe(1000);
    expect(classifyHhiBand(1000)).toBe("분산");
    expect(computeEffectiveCompetitors([0.25, 0.25, 0.25, 0.25])).toBe(4);
    expect(computeEffectiveCompetitors([1])).toBe(1);
  });

  it("distinguishes unanimous vs fragmented AI models", () => {
    const unanimous = computeAiDisagreement([
      { top1Id: "a", topIds: ["a", "b"] },
      { top1Id: "a", topIds: ["a", "b"] },
      { top1Id: "a", topIds: ["a", "b"] },
    ]);
    expect(unanimous.disagreementIndex).toBe(0);
    expect(unanimous.distinctLeadersCount).toBe(1);

    const fragmented = computeAiDisagreement([
      { top1Id: "a", topIds: ["a", "b"] },
      { top1Id: "c", topIds: ["c", "d"] },
      { top1Id: "e", topIds: ["e", "f"] },
    ]);
    expect(fragmented.disagreementIndex).toBe(100);
    expect(fragmented.distinctLeadersCount).toBe(3);
  });

  it("tracks multi-week Top-1 streak, Top-5 turnover, and new entrants", () => {
    const locked = analyzeHistory(makeLockedHistory(), BASE_MODELS);
    expect(locked).not.toBeNull();
    expect(locked!.top1StreakWeeks).toBe(6);
    expect(locked!.top5TurnoverPct).toBe(0);
    expect(locked!.newEntrantsTop5Count).toBe(0);

    const volatile = analyzeHistory(makeVolatileHistory(), BASE_MODELS);
    expect(volatile).not.toBeNull();
    expect(volatile!.top1StreakWeeks).toBe(1);
    expect(volatile!.top5TurnoverPct).toBeGreaterThan(30);
    expect(volatile!.newEntrantsTop5Count).toBeGreaterThanOrEqual(1);
    expect(volatile!.series.find((s) => s.entityId === "new-7")?.isNewEntrant).toBe(true);
  });

  it("builds per-AI citation matrix strictly from responses / answers", () => {
    const raw: CategoryCitationsResponse = {
      week_start: "2026-12-20",
      types: [
        {
          type: "portal",
          by_model: [
            { model_id: "serpapi/naver-ai-overview", responses: 8, questions: 10, answers: 10 },
            { model_id: "openai/gpt-5", responses: 1, questions: 10, answers: 10 },
          ],
        },
        {
          type: "media",
          by_model: [
            { model_id: "serpapi/naver-ai-overview", responses: 0, questions: 10, answers: 10 },
            { model_id: "openai/gpt-5", responses: 5, questions: 10, answers: 10 },
          ],
        },
      ],
      domains: [],
    };
    const natAvgs = computeRegionalSourceAverages({
      scope: "regional",
      types: [
        {
          type: "portal",
          by_model: [
            { model_id: "serpapi/naver-ai-overview", responses: 25, questions: 25, answers: 100 },
            { model_id: "openai/gpt-5", responses: 5, questions: 5, answers: 100 },
          ],
        },
      ],
    });
    expect(natAvgs.portal).toBe(15);

    const matrix = buildCitationMatrix(raw, BASE_MODELS.slice(0, 2), "medical", natAvgs);
    expect(matrix).toHaveLength(2);
    expect(matrix[0].type).toBe("portal");
    expect(matrix[0].totalSharePct).toBe(45);
    expect(matrix[0].nationalAvgPct).toBe(15);
    expect(matrix[0].deltaVsNationalPct).toBe(30);
    expect(matrix[0].cells[0].sharePct).toBe(80);
    expect(matrix[0].cells[1].sharePct).toBe(10);
    expect(matrix[1].cells[1].sharePct).toBe(50);
    expect(matrix[1].deltaVsNationalPct).toBeNull();
  });

  it("enforces medical playbook safety (의료법 제56조) and excludes café copy", () => {
    expect(detectPlaybookDomain("places-dentists", "치과")).toBe("medical");
    expect(detectPlaybookDomain("places-dermatology", "피부과")).toBe("medical");
    expect(detectPlaybookDomain("places-cafes", "카페 및 베이커리")).toBe("fnb");

    const note = getComplianceNote("medical");
    expect(note).toContain("의료법 제56조");

    const medShopping = getSourceMeta("shopping", "medical");
    const medDir = getSourceMeta("directory", "medical");
    const medPortal = getSourceMeta("portal", "medical");
    expect(medShopping.actionHint).not.toContain("배달앱");
    expect(medDir.actionHint).not.toContain("대표 메뉴 사진");
    expect(medPortal.actionHint).not.toContain("입소문");
    expect(medPortal.actionHint).toContain("의료법");
  });

  it("calibrates monopolized+locked region as 고착 철옹성 (<40) and open+volatile higher", () => {
    const mono = analyzeRegion(
      makeSampleResponse({ regionSlug: "gangnam", monopolized: true, leafKey: "places-dentists" }),
      {
        regionId: "gangnam",
        regionSlug: "gangnam",
        regionNameKo: "서울 강남구",
        leafKey: "places-dentists",
        leafNameKo: "치과",
      },
      { history: makeLockedHistory() }
    );
    const open = analyzeRegion(
      makeSampleResponse({ regionSlug: "mapo", monopolized: false, leafKey: "places-dentists" }),
      {
        regionId: "mapo",
        regionSlug: "mapo",
        regionNameKo: "서울 마포구",
        leafKey: "places-dentists",
        leafNameKo: "치과",
      },
      { history: makeVolatileHistory() }
    );

    expect(mono.entryGapScore).toBeLessThan(35);
    expect(mono.entryGrade).toBe("고착 철옹성");
    expect(mono.citationOpennessPct).toBe(0); // media + other excluded from accessible!
    expect(mono.complianceNote).toContain("의료법 제56조");
    expect(mono.models[0].responseExcerpt).not.toContain("**");
    expect(mono.models[0].responseExcerpt).not.toContain("##");

    expect(open.entryGapScore).toBeGreaterThan(mono.entryGapScore + 30);
    expect(open.citationOpennessPct).toBe(100);
    expect(open.disagreementIndex).toBeGreaterThan(mono.disagreementIndex);

    const verdict = compareRegions(mono, open);
    expect(verdict.winner).toBe("B");
    expect(verdict.headline).toContain("마포구가");
    expect(verdict.headline).not.toContain("이(가)");
    expect(verdict.takeaway).toContain("결론:");
    expect(verdict.cautions.some((c) => c.includes("의료법 제56조"))).toBe(true);
  });

  it("emits dataSkewWarnings when week, methodology version, or status differ", () => {
    const a = analyzeRegion(
      makeSampleResponse({
        regionSlug: "a",
        monopolized: true,
        weekStart: "2026-12-13",
        methodologyVersion: "7.1",
        status: "retired",
      }),
      { regionId: "a", regionSlug: "a", regionNameKo: "서울 A구", leafKey: "cafe", leafNameKo: "카페" }
    );
    const b = analyzeRegion(
      makeSampleResponse({
        regionSlug: "b",
        monopolized: false,
        weekStart: "2026-12-20",
        methodologyVersion: "7.2",
      }),
      { regionId: "b", regionSlug: "b", regionNameKo: "서울 B구", leafKey: "cafe", leafNameKo: "카페" },
      { questionMeta: { id: "q-b", slug: "cafe--b", text: "b", status: "active", gate: { published: false } } }
    );

    const verdict = compareRegions(a, b);
    // 4 core skew checks + optional pre-v7.0 panel history warning only when history present
    expect(verdict.dataSkewWarnings.length).toBe(4);
  });

  it("simulates exact ties as 공동 N위 without contradicting #1 leader", () => {
    const mono = analyzeRegion(
      makeSampleResponse({ regionSlug: "gangnam", monopolized: true }),
      { regionId: "gangnam", regionSlug: "gangnam", regionNameKo: "서울 강남구", leafKey: "cafe", leafNameKo: "카페" }
    );
    // Exact sweep of #1 across every model => exact tie with 독점강자 (100.0)
    const tieSim = simulateEntry(
      mono,
      Object.fromEntries(BASE_MODELS.map((m) => [m.model_id, 1]))
    );
    expect(tieSim.simulatedScore).toBeCloseTo(100.0, 1);
    expect(tieSim.predictedRank).toBe(1);
    expect(tieSim.isTiedRank).toBe(true);
    expect(tieSim.tiedEntities).toContain("독점강자");
    expect(tieSim.beatsEntities).not.toContain("독점강자");
    expect(tieSim.gapToTop1).toBe(0);

    // Partial sweep (naver-brief + chatgpt + naver-tab = 62.0) beats nothing against 100.0 leader
    const partialSim = simulateEntry(mono, {
      "serpapi/naver-ai-overview": 1,
      "openai/gpt-5": 1,
      "serpapi/naver-ai-mode": 1,
    });
    expect(partialSim.simulatedScore).toBeCloseTo(62.0, 1);
    expect(partialSim.isTiedRank).toBe(false);
    expect(partialSim.predictedRank).toBe(3);
  });
});

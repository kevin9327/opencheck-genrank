import { describe, expect, it } from "vitest";
import {
  analyzeRegion,
  compareRegions,
  computeAiDisagreement,
  computeHhiIndex,
  computeV72ModelScore,
  simulateEntry,
} from "../analytics";
import type { QuestionResultsResponse } from "../types";

function makeSampleResponse(opts: {
  regionSlug: string;
  monopolized: boolean;
}): QuestionResultsResponse {
  const models = [
    { model_id: "naver-brief", name: "네이버 AI 브리핑", weight: 0.33, collection: "serp" as const },
    { model_id: "chatgpt", name: "ChatGPT", weight: 0.18, collection: "api" as const },
    { model_id: "claude", name: "Claude", weight: 0.13, collection: "api" as const },
    { model_id: "google-aio", name: "구글 AI 개요", weight: 0.13, collection: "serp" as const },
    { model_id: "gemini", name: "Gemini", weight: 0.12, collection: "api" as const },
    { model_id: "naver-tab", name: "네이버 AI탭", weight: 0.11, collection: "serp" as const },
  ];

  const responses = models.map((m, idx) => {
    const entities = opts.monopolized
      ? [
          { id: "shop-1", slug: "shop-1", name: "독점카페", rank: 1 },
          { id: "shop-2", slug: "shop-2", name: "단골카페", rank: 2 },
        ]
      : [
          { id: `shop-${idx + 1}`, slug: `shop-${idx + 1}`, name: `로컬카페${idx + 1}`, rank: 1 },
          { id: `shop-${((idx + 1) % 6) + 1}`, slug: `shop-${((idx + 1) % 6) + 1}`, name: `로컬카페${((idx + 1) % 6) + 1}`, rank: 2 },
        ];

    return {
      model_id: m.model_id,
      response_text: `${entities[0].name}을(를) 추천합니다.`,
      entities,
      citations: opts.monopolized
        ? [{ url: "https://news.example.com/a", domain: "news.example.com", title: "기사", type: "media" }]
        : [{ url: "https://blog.naver.com/post1", domain: "blog.naver.com", title: "동네 후기", type: "portal" }],
      status: "ok" as const,
    };
  });

  return {
    question: {
      id: `q-${opts.regionSlug}`,
      slug: `cafe--${opts.regionSlug}`,
      text: `${opts.regionSlug} 분위기 좋은 카페 추천해줘`,
      status: "active",
      region_id: opts.regionSlug,
    },
    week_start: "2026-12-20",
    methodology_version: "7.2",
    models,
    responses,
    entities: opts.monopolized
      ? [
          { id: "shop-1", slug: "shop-1", name: "독점카페" },
          { id: "shop-2", slug: "shop-2", name: "단골카페" },
        ]
      : [1, 2, 3, 4, 5, 6].map((n) => ({
          id: `shop-${n}`,
          slug: `shop-${n}`,
          name: `로컬카페${n}`,
        })),
  };
}

describe("GenRank v7.2 analytics engine", () => {
  it("computes exact v7.2 nDCG decay scores", () => {
    expect(computeV72ModelScore(1, 0.33)).toBeCloseTo(33.0, 4);
    expect(computeV72ModelScore(2, 0.33)).toBeCloseTo(33 / (1 + Math.log10(2)), 4);
    expect(computeV72ModelScore(10, 0.25)).toBeCloseTo(12.5, 4);
    expect(computeV72ModelScore(null, 0.33)).toBe(0);
  });

  it("computes HHI concentration accurately", () => {
    expect(computeHhiIndex([1])).toBe(100);
    expect(computeHhiIndex([0.25, 0.25, 0.25, 0.25])).toBe(0);
    expect(computeHhiIndex([0.9, 0.05, 0.05])).toBeGreaterThan(70);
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

  it("ranks fragmented open neighborhood higher than monopolized neighborhood", () => {
    const mono = analyzeRegion(
      makeSampleResponse({ regionSlug: "gangnam", monopolized: true }),
      {
        regionId: "gangnam",
        regionSlug: "gangnam",
        regionNameKo: "서울 강남구",
        leafKey: "cafe",
        leafNameKo: "카페",
      }
    );
    const open = analyzeRegion(
      makeSampleResponse({ regionSlug: "mapo", monopolized: false }),
      {
        regionId: "mapo",
        regionSlug: "mapo",
        regionNameKo: "서울 마포구",
        leafKey: "cafe",
        leafNameKo: "카페",
      }
    );

    const verdict = compareRegions(mono, open);
    expect(verdict.winner).toBe("B");
    expect(verdict.headline).toContain("마포구가");
    expect(verdict.headline).not.toContain("이(가)");
    expect(open.entryOpportunityScore).toBeGreaterThan(mono.entryOpportunityScore);
    expect(open.disagreementIndex).toBeGreaterThan(mono.disagreementIndex);
  });

  it("simulates predicted entry rank using exact regional weights", () => {
    const open = analyzeRegion(
      makeSampleResponse({ regionSlug: "mapo", monopolized: false }),
      {
        regionId: "mapo",
        regionSlug: "mapo",
        regionNameKo: "서울 마포구",
        leafKey: "cafe",
        leafNameKo: "카페",
      }
    );
    const sim = simulateEntry(open, {
      "naver-brief": 1,
      chatgpt: 1,
      "naver-tab": 1,
    });
    expect(sim.simulatedScore).toBeCloseTo(62.0, 1);
    expect(sim.predictedRank).toBe(1);
    expect(sim.gapToTop1).toBe(0);
  });
});

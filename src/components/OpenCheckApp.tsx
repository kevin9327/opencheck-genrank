"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compareRegions } from "@/lib/analytics";
import { AiJuryPanel } from "./AiJuryPanel";
import { CitationMatrix } from "./CitationMatrix";
import { EntityAutopsyDrawer } from "./EntityAutopsyDrawer";
import { EntrySimulator } from "./EntrySimulator";
import { HistoryBumpChart } from "./HistoryBumpChart";
import { IncumbentTable } from "./IncumbentTable";
import { MarketQuadrant } from "./MarketQuadrant";
import { MetricCompareBar } from "./MetricCompareBar";
import { StoreSearchPanel } from "./StoreSearchPanel";
import type {
  CitationMatrixRow,
  ComparisonVerdict,
  EntityScoreRow,
  MethodologyInfo,
  QuotaTelemetry,
  RegionAnalysis,
} from "@/lib/types";

interface CatalogCategory {
  key: string;
  nameKo: string;
  nameEn: string;
  regionCount: number;
  regionIds: string[];
}

interface CatalogRegion {
  id: string;
  slug: string;
  nameKo: string;
  nameEn: string;
  level: string;
  parentId: string | null;
  leafCount: number;
}

interface PresetPair {
  label: string;
  leafKey: string;
  regionAId: string;
  regionBId: string;
}

interface CatalogData {
  latestCompletedWeek: string | null;
  runStatus: string | null;
  questionsCompleted: number | null;
  questionsTotal: number | null;
  methodology: MethodologyInfo | null;
  totalRegions: number;
  totalCategories: number;
  categories: CatalogCategory[];
  regions: CatalogRegion[];
  presets: PresetPair[];
  telemetry: QuotaTelemetry;
}

interface CompareApiResponse {
  verdict: ComparisonVerdict;
  partialWarnings?: string[];
  citationMatrix: CitationMatrixRow[];
  citationMatrixWeek: string | null;
  nationalBenchmarkDomains: Array<{
    domain: string;
    type: string;
    responses: number;
    questions: number;
  }>;
  telemetry: QuotaTelemetry;
}

function buildMarkdownReport(verdict: ComparisonVerdict): string {
  const { regionA, regionB } = verdict;
  const lines = [
    `# 여기에 열어도 될까? — AI 상권 진입장벽 판정서`,
    `- **업종**: ${regionA.leafNameKo}`,
    `- **비교 상권**: ${regionA.regionNameKo} vs ${regionB.regionNameKo}`,
    `- **측정 주**: A ${regionA.weekStart} / B ${regionB.weekStart} (방법론 A v${regionA.methodologyVersion} / B v${regionB.methodologyVersion})`,
    `- **출처**: GenRank.com`,
    ``,
    `## 최종 상대 판정`,
    `**${verdict.headline}**`,
    verdict.takeaway,
    ...verdict.reasons.map((r) => `- ${r}`),
    ``,
    `## 핵심 진입장벽 지표`,
    `| 지표 | ${regionA.regionNameKo} | ${regionB.regionNameKo} |`,
    `|---|---|---|`,
    `| 포지셔닝 / 틈새 지수 | ${regionA.entryGapScore}점 (${regionA.marketQuadrant} · ${regionA.entryGrade}) | ${regionB.entryGapScore}점 (${regionB.marketQuadrant} · ${regionB.entryGrade}) |`,
    `| 기존 강자 고착도 (낮을수록 유리) | ${regionA.entrenchmentScore}점 | ${regionB.entrenchmentScore}점 |`,
    `| 4주 상위 3곳 점유율 (CR3) | ${regionA.top3SharePct}% | ${regionB.top3SharePct}% |`,
    `| 표준 HHI (0~10,000) / 실질 경쟁사 | ${regionA.hhiClassic} / ${regionA.effectiveCompetitors}곳 | ${regionB.hhiClassic} / ${regionB.effectiveCompetitors}곳 |`,
    `| AI 의견 분열도 (높을수록 틈새) | ${regionA.disagreementIndex}점 (1위 ${regionA.distinctLeadersCount}곳) | ${regionB.disagreementIndex}점 (1위 ${regionB.distinctLeadersCount}곳) |`,
    ``,
    `## 개업 첫 30일 채널 우선순위`,
    `### ${regionA.regionNameKo}`,
    ...regionA.marketingPriorities.map((p) => `- ${p}`),
    `### ${regionB.regionNameKo}`,
    ...regionB.marketingPriorities.map((p) => `- ${p}`),
    ``,
    `> 출처: GenRank.com · 임대료·권리금·유동인구·실제 매출은 별도 현장 실사가 필요합니다.`,
  ];
  return lines.join("\n");
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function OpenCheckApp() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [catalogError, setCatalogError] = useState<{
    message: string;
    code?: string;
    retryAfterSec?: number | null;
  } | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [categoryQuery, setCategoryQuery] = useState("");
  const [leafKey, setLeafKey] = useState("");
  const [regionAId, setRegionAId] = useState("");
  const [regionBId, setRegionBId] = useState("");

  const [compareData, setCompareData] = useState<CompareApiResponse | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<{
    message: string;
    code?: string;
    retryAfterSec?: number | null;
  } | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [autopsyTarget, setAutopsyTarget] = useState<{
    entity: EntityScoreRow;
    region: RegionAnalysis | null;
    regionIdOverride?: string | null;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const runCompare = useCallback(
    async (leaf: string, a: string, b: string, pushUrl = true, weekParam?: string | null) => {
      if (!leaf || !a || !b || a === b) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setCompareLoading(true);
      setCompareError(null);
      setAutopsyTarget(null);

      if (pushUrl && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("leaf", leaf);
        url.searchParams.set("a", a);
        url.searchParams.set("b", b);
        window.history.replaceState({}, "", url.toString());
      }

      try {
        const params = new URLSearchParams({ leaf, a, b });
        const wk = weekParam ?? catalog?.latestCompletedWeek ?? null;
        if (wk) params.set("w", wk);
        const res = await fetch(`/api/genrank/compare?${params.toString()}`, {
          signal: controller.signal,
        });
      const json = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setCompareData(null);
        const retry = typeof json.retryAfterSec === "number" ? json.retryAfterSec : null;
        if (retry && retry > 0) setCooldownSec(retry);
        setCompareError({
          message: json.error ?? "상권 비교 데이터를 가져오지 못했습니다.",
          code: json.code,
          retryAfterSec: retry,
        });
        return;
      }
      setCompareData(json as CompareApiResponse);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setCompareData(null);
      setCompareError({
        message: "네트워크 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.",
        code: "NETWORK_ERROR",
      });
    } finally {
      if (!controller.signal.aborted) setCompareLoading(false);
    }
  }, [catalog?.latestCompletedWeek]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch("/api/genrank/catalog");
      const json = await res.json();
      if (!res.ok) {
        const retry = typeof json.retryAfterSec === "number" ? json.retryAfterSec : null;
        if (retry && retry > 0) setCooldownSec(retry);
        setCatalogError({
          message: json.error ?? "상권 목록을 불러오지 못했습니다.",
          code: json.code,
          retryAfterSec: retry,
        });
        return;
      }
      const data = json as CatalogData;
      setCatalog(data);

      // Validate URL params against real catalog before firing upstream compare
      const params =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const qLeaf = params.get("leaf");
      const qA = params.get("a");
      const qB = params.get("b");
      const validCat = qLeaf ? data.categories.find((c) => c.key === qLeaf) : undefined;
      const validPair =
        validCat &&
        qA &&
        qB &&
        qA !== qB &&
        validCat.regionIds.includes(qA) &&
        validCat.regionIds.includes(qB);

      if (validPair && qLeaf && qA && qB) {
        setLeafKey(qLeaf);
        setRegionAId(qA);
        setRegionBId(qB);
        void runCompare(qLeaf, qA, qB, false, data.latestCompletedWeek);
      } else if (data.presets.length > 0) {
        const p = data.presets[0];
        setLeafKey(p.leafKey);
        setRegionAId(p.regionAId);
        setRegionBId(p.regionBId);
        void runCompare(p.leafKey, p.regionAId, p.regionBId, false, data.latestCompletedWeek);
      }
    } catch {
      setCatalogError({
        message: "서버와 통신할 수 없습니다. 잠시 후 다시 시도해 주세요.",
        code: "NETWORK_ERROR",
      });
    } finally {
      setCatalogLoading(false);
    }
  }, [runCompare]);

  useEffect(() => {
    void loadCatalog();
    return () => abortRef.current?.abort();
  }, [loadCatalog]);

  const filteredCategories = useMemo(() => {
    if (!catalog) return [];
    const q = categoryQuery.trim().toLowerCase();
    if (!q) return catalog.categories;
    return catalog.categories.filter(
      (c) =>
        c.nameKo.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.key.toLowerCase().includes(q)
    );
  }, [catalog, categoryQuery]);

  const resolveRegionsForLeaf = useCallback(
    (nextLeaf: string, currentA: string, currentB: string) => {
      if (!catalog) return { a: currentA, b: currentB };
      const cat = catalog.categories.find((c) => c.key === nextLeaf);
      if (!cat) return { a: currentA, b: currentB };
      const allowed = new Set(cat.regionIds);
      const list = catalog.regions.filter((r) => allowed.has(r.id));
      const nextA = allowed.has(currentA) ? currentA : list[0]?.id ?? "";
      const nextB =
        allowed.has(currentB) && currentB !== nextA
          ? currentB
          : list.find((r) => r.id !== nextA)?.id ?? "";
      return { a: nextA, b: nextB };
    },
    [catalog]
  );

  // Sync leafKey cleanly when search filter narrows out current selection
  const handleCategorySearch = (q: string) => {
    setCategoryQuery(q);
    if (!catalog) return;
    const trimmed = q.trim().toLowerCase();
    const matches = trimmed
      ? catalog.categories.filter(
          (c) =>
            c.nameKo.toLowerCase().includes(trimmed) ||
            c.nameEn.toLowerCase().includes(trimmed) ||
            c.key.toLowerCase().includes(trimmed)
        )
      : catalog.categories;
    if (matches.length > 0 && !matches.some((m) => m.key === leafKey)) {
      const nextLeaf = matches[0].key;
      const pair = resolveRegionsForLeaf(nextLeaf, regionAId, regionBId);
      setLeafKey(nextLeaf);
      setRegionAId(pair.a);
      setRegionBId(pair.b);
    }
  };

  const selectedCategory = useMemo(
    () => catalog?.categories.find((c) => c.key === leafKey) ?? null,
    [catalog, leafKey]
  );

  const availableRegions = useMemo(() => {
    if (!catalog || !selectedCategory) return [];
    const allowed = new Set(selectedCategory.regionIds);
    return catalog.regions.filter((r) => allowed.has(r.id));
  }, [catalog, selectedCategory]);

  const regionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of catalog?.regions ?? []) {
      map.set(r.id, r.nameKo);
    }
    return map;
  }, [catalog]);

  const regionNameBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of catalog?.regions ?? []) {
      map[r.slug] = r.nameKo;
    }
    return map;
  }, [catalog]);

  const groupedRegions = useMemo(() => {
    const groups = new Map<string, CatalogRegion[]>();
    for (const r of availableRegions) {
      const groupName = (r.parentId && regionNameById.get(r.parentId)) || "시·도 / 기타";
      const list = groups.get(groupName) ?? [];
      list.push(r);
      groups.set(groupName, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], "ko"));
  }, [availableRegions, regionNameById]);

  const handleCategoryChange = (nextLeaf: string) => {
    const pair = resolveRegionsForLeaf(nextLeaf, regionAId, regionBId);
    setLeafKey(nextLeaf);
    setRegionAId(pair.a);
    setRegionBId(pair.b);
  };

  // Instant client-side swap (0 API calls) when flipping the active pair
  const handleSwap = () => {
    if (!regionAId || !regionBId || regionAId === regionBId) return;
    const nextA = regionBId;
    const nextB = regionAId;
    setRegionAId(nextA);
    setRegionBId(nextB);

    if (
      compareData &&
      compareData.verdict.regionA.leafKey === leafKey &&
      compareData.verdict.regionA.regionId === regionAId &&
      compareData.verdict.regionB.regionId === regionBId
    ) {
      const flipped = compareRegions(compareData.verdict.regionB, compareData.verdict.regionA);
      // Preserve server-side partialWarnings across client-side 0-API swaps
      setCompareData({
        ...compareData,
        verdict: flipped,
        partialWarnings: compareData.partialWarnings ?? [],
      });
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("leaf", leafKey);
        url.searchParams.set("a", nextA);
        url.searchParams.set("b", nextB);
        window.history.replaceState({}, "", url.toString());
      }
      return;
    }

    void runCompare(leafKey, nextA, nextB);
  };

  const handleCopyMarkdown = async () => {
    if (!compareData) return;
    const ok = await copyTextSafely(buildMarkdownReport(compareData.verdict));
    setCopyStatus(
      ok ? "판정서 마크다운이 복사되었습니다." : "복사 권한이 없습니다. 인쇄/PDF를 이용해 주세요."
    );
    window.setTimeout(() => setCopyStatus(null), 2600);
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    const ok = await copyTextSafely(window.location.href);
    setCopyStatus(ok ? "비교 공유 링크가 복사되었습니다." : "주소창에서 링크를 직접 복사해 주세요.");
    window.setTimeout(() => setCopyStatus(null), 2600);
  };

  const verdict = compareData?.verdict ?? null;
  const telemetry = compareData?.telemetry ?? catalog?.telemetry ?? null;
  const isDirtySelection =
    verdict !== null &&
    (verdict.regionA.leafKey !== leafKey ||
      verdict.regionA.regionId !== regionAId ||
      verdict.regionB.regionId !== regionBId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Masthead */}
      <header className="border-b-2 border-[var(--ink)] pb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-widest text-[var(--muted)] uppercase">
              OpenCheck · Pre-Opening AI Catchment Audit
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
              여기에 열어도 될까?
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
              권리금 계약 전 후보 동네 두 곳을 비교해 기존 강자의{" "}
              <strong>4주 고착도(CR3·HHI·연속 1위 주수)</strong>, AI 의견 분열 틈새,{" "}
              <strong>업종별 맞춤 출처 공략</strong>을 한 장의 판정서로 확인합니다.
            </p>
          </div>

          <div className="flex flex-col items-start gap-1 text-xs sm:items-end">
            <span className="border border-[var(--ink)] bg-white px-2.5 py-1 font-semibold">
              출처: GenRank.com
            </span>
            <span className="tabular-nums text-[var(--muted)]">
              측정 주: {verdict?.regionA.weekStart ?? catalog?.latestCompletedWeek ?? "확인 중"}
              {verdict
                ? ` · v${verdict.regionA.methodologyVersion}`
                : catalog?.methodology?.currentVersion
                  ? ` · v${catalog.methodology.currentVersion}`
                  : ""}
            </span>
            {catalog?.methodology?.nextVersion && (
              <span className="tabular-nums text-[11px] text-amber-800">
                v{catalog.methodology.nextVersion} 적용 예정 (
                {catalog.methodology.nextEffectiveFrom})
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Selector Control Strip */}
      <section className="no-print mt-6 border border-[var(--line)] bg-white p-4 sm:p-5">
        {catalogLoading ? (
          <div className="space-y-3 py-2">
            <div className="h-4 w-56 animate-pulse bg-stone-200" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="h-11 animate-pulse bg-stone-100" />
              <div className="h-11 animate-pulse bg-stone-100" />
              <div className="h-11 animate-pulse bg-stone-100" />
              <div className="h-11 animate-pulse bg-stone-200" />
            </div>
          </div>
        ) : catalogError ? (
          <div className="border-l-4 border-l-amber-600 bg-amber-50 p-4 text-sm">
            <p className="font-bold text-amber-950">
              상권 데이터를 불러올 수 없습니다 ({catalogError.code ?? "ERROR"})
            </p>
            <p className="mt-1 text-amber-900">{catalogError.message}</p>
            <button
              type="button"
              disabled={cooldownSec > 0}
              onClick={() => void loadCatalog()}
              className="mt-3 min-h-[40px] border border-amber-900 bg-white px-4 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cooldownSec > 0 ? `${cooldownSec}초 후 다시 불러오기` : "다시 불러오기"}
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs font-semibold text-[var(--muted)]">
                전국 {catalog?.totalRegions ?? 0}개 실측 지역 · {catalog?.totalCategories ?? 0}개
                업종
                {catalog?.questionsCompleted && catalog?.questionsTotal
                  ? ` (이번 주 수집 ${catalog.questionsCompleted}/${catalog.questionsTotal})`
                  : ""}
              </div>
              {catalog && catalog.presets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">바로 비교:</span>
                  {catalog.presets.map((p) => (
                    <button
                      key={`${p.leafKey}-${p.regionAId}-${p.regionBId}`}
                      type="button"
                      disabled={cooldownSec > 0}
                      onClick={() => {
                        setCategoryQuery("");
                        setLeafKey(p.leafKey);
                        setRegionAId(p.regionAId);
                        setRegionBId(p.regionBId);
                        void runCompare(p.leafKey, p.regionAId, p.regionBId);
                      }}
                      className="min-h-[34px] border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 text-xs font-medium hover:border-[var(--ink)] hover:bg-stone-100 disabled:opacity-50"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runCompare(leafKey, regionAId, regionBId);
              }}
              className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-4">
                <label
                  htmlFor="category-search"
                  className="block text-xs font-semibold text-[var(--muted)]"
                >
                  1. 창업 업종 검색·선택 ({filteredCategories.length}개)
                </label>
                <div className="mt-1 flex flex-col gap-1.5 sm:flex-row">
                  <input
                    id="category-search"
                    type="text"
                    value={categoryQuery}
                    onChange={(e) => handleCategorySearch(e.target.value)}
                    placeholder="업종 검색 (카페, 치과)"
                    className="min-h-[42px] w-full border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs focus:border-[var(--ink)] focus:outline-none sm:w-36"
                  />
                  <select
                    id="category-select"
                    aria-label="창업 업종 선택"
                    value={leafKey}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="min-h-[42px] w-full border border-[var(--line-strong)] bg-white px-2.5 text-sm font-medium focus:border-[var(--ink)] focus:outline-none"
                  >
                    {filteredCategories.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.nameKo} ({c.regionCount})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="region-a"
                  className="block text-xs font-bold text-[var(--region-a)]"
                >
                  2. 후보 상권 A
                </label>
                <select
                  id="region-a"
                  value={regionAId}
                  onChange={(e) => setRegionAId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full border border-[var(--region-a)] bg-white px-2.5 text-sm font-medium focus:outline-none"
                >
                  {groupedRegions.map(([group, list]) => (
                    <optgroup key={group} label={group}>
                      {list.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nameKo}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="md:col-span-1">
                <button
                  type="button"
                  title="상권 A와 B 바꾸기"
                  aria-label="후보 상권 A와 B 서로 바꾸기"
                  disabled={compareLoading || cooldownSec > 0}
                  onClick={handleSwap}
                  className="min-h-[42px] w-full border border-[var(--line-strong)] bg-[var(--paper)] text-sm font-bold hover:bg-stone-100 disabled:opacity-50"
                >
                  ⇄
                </button>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="region-b"
                  className="block text-xs font-bold text-[var(--region-b)]"
                >
                  3. 후보 상권 B
                </label>
                <select
                  id="region-b"
                  value={regionBId}
                  onChange={(e) => setRegionBId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full border border-[var(--region-b)] bg-white px-2.5 text-sm font-medium focus:outline-none"
                >
                  {groupedRegions.map(([group, list]) => (
                    <optgroup key={group} label={group}>
                      {list.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nameKo}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="md:col-span-1">
                <button
                  type="submit"
                  disabled={
                    compareLoading ||
                    cooldownSec > 0 ||
                    !leafKey ||
                    !regionAId ||
                    !regionBId ||
                    regionAId === regionBId
                  }
                  className="min-h-[42px] w-full bg-[var(--ink)] px-3 text-sm font-bold text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-300"
                >
                  {compareLoading ? "분석" : cooldownSec > 0 ? `${cooldownSec}s` : "판정"}
                </button>
              </div>
            </form>

            {regionAId && regionAId === regionBId && (
              <p className="mt-2 text-xs text-red-700">서로 다른 두 상권을 선택해 주세요.</p>
            )}
            {isDirtySelection && !compareLoading && (
              <p className="mt-2 text-xs text-amber-800">
                선택 값이 변경되었습니다. <strong>판정</strong> 버튼을 눌러 새 결과를 불러오세요.
              </p>
            )}
          </>
        )}
      </section>

      {/* Lazy Store / Transfer-Listing AI Diagnostic Search (0 API calls on initial load) */}
      {!catalogLoading && !catalogError && (
        <StoreSearchPanel
          regionA={verdict?.regionA ?? null}
          regionB={verdict?.regionB ?? null}
          onSelectEntity={(entity, region, regionIdOverride) =>
            setAutopsyTarget({ entity, region, regionIdOverride })
          }
        />
      )}

      {telemetry?.staleAt && (
        <div className="mt-4 border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          안내: GenRank.com 지수 갱신 또는 한도 보호로 이전 캐시 응답(
          {new Date(telemetry.staleAt).toLocaleString("ko-KR")})을 표시하고 있습니다.
        </div>
      )}

      {compareError && (
        <div className="mt-6 border-l-4 border-l-red-700 bg-red-50 p-4 text-sm">
          <p className="font-bold text-red-950">상권 비교 실패 ({compareError.code ?? "ERROR"})</p>
          <p className="mt-1 text-red-900">{compareError.message}</p>
          <button
            type="button"
            disabled={cooldownSec > 0}
            onClick={() => void runCompare(leafKey, regionAId, regionBId)}
            className="mt-3 min-h-[38px] border border-red-900 bg-white px-3 text-xs font-semibold text-red-950 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cooldownSec > 0 ? `${cooldownSec}초 후 다시 시도` : "다시 시도"}
          </button>
        </div>
      )}

      {compareLoading && (
        <div className="mt-6 space-y-4">
          <div className="h-44 animate-pulse border border-[var(--line)] bg-white" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="h-36 animate-pulse border border-[var(--line)] bg-white" />
            <div className="h-36 animate-pulse border border-[var(--line)] bg-white" />
            <div className="h-36 animate-pulse border border-[var(--line)] bg-white" />
          </div>
        </div>
      )}

      {!compareLoading && verdict && (
        <main className={`mt-6 space-y-8 ${isDirtySelection ? "opacity-60 transition-opacity" : ""}`}>
          {(() => {
            const warnings = [
              ...verdict.dataSkewWarnings,
              ...(compareData?.partialWarnings ?? []),
            ];
            if (warnings.length === 0) return null;
            return (
              <div className="border-l-4 border-l-amber-600 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
                {warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            );
          })()}

          {/* 1. Final Verdict Banner */}
          <section className="print-break-avoid border-2 border-[var(--ink)] bg-white p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="bg-[var(--ink)] px-2 py-0.5 text-white">상대 비교 판정서</span>
                  <span className="text-[var(--muted)]">업종: {verdict.regionA.leafNameKo}</span>
                  <span className="text-[var(--muted)]">
                    · 측정 주: {verdict.regionA.weekStart}
                    {verdict.regionB.weekStart !== verdict.regionA.weekStart
                      ? ` / ${verdict.regionB.weekStart}`
                      : ""}
                  </span>
                </div>
                <h2 className="mt-2.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                  {verdict.headline}
                </h2>
                {verdict.takeaway && (
                  <p className="mt-1.5 max-w-2xl text-xs font-medium leading-relaxed text-stone-700 sm:text-sm">
                    {verdict.takeaway}
                  </p>
                )}
              </div>

              <div className="no-print flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] border border-[var(--ink)] bg-white px-3 text-xs font-semibold hover:bg-stone-100"
                >
                  판정서 인쇄 / PDF
                </button>
                <button
                  type="button"
                  disabled={isDirtySelection}
                  title={isDirtySelection ? "새 판정을 먼저 실행해 주세요" : undefined}
                  onClick={() => void handleCopyMarkdown()}
                  className="min-h-[38px] border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-xs font-semibold hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  마크다운 복사
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[38px] border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-xs font-semibold hover:bg-stone-100"
                >
                  비교 링크 복사
                </button>
              </div>
            </div>

            {copyStatus && <p className="mt-2 text-xs font-semibold text-[var(--ok)]">{copyStatus}</p>}

            <div className="mt-5 grid grid-cols-1 gap-4 border-y border-[var(--line)] py-4 sm:grid-cols-2">
              {[
                {
                  key: "A" as const,
                  region: verdict.regionA,
                  color: "var(--region-a)",
                  bg: "var(--region-a-soft)",
                },
                {
                  key: "B" as const,
                  region: verdict.regionB,
                  color: "var(--region-b)",
                  bg: "var(--region-b-soft)",
                },
              ].map(({ key, region, color, bg }) => {
                const isWinner = verdict.winner === key;
                return (
                  <div
                    key={region.regionId}
                    className="flex items-center justify-between border border-[var(--line)] p-4"
                    style={{ backgroundColor: isWinner ? bg : "#ffffff" }}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold" style={{ color }}>
                          후보 {key}
                        </span>
                        {isWinner && (
                          <span className="bg-[var(--ok)] px-1.5 py-0.5 text-[11px] font-bold text-white">
                            AI 틈새 우위
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold">{region.regionNameKo}</div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        <strong className="text-[var(--ink)]">{region.marketQuadrant}</strong> ·{" "}
                        활성 AI {region.activeModelCount}/{region.totalModelCount}곳
                        {(() => {
                          const parts: string[] = [];
                          if (region.demand?.naverMobile != null) parts.push(`모바일 ${region.demand.naverMobile}`);
                          if (region.demand?.naverPc != null) parts.push(`PC ${region.demand.naverPc}`);
                          if (region.demand?.google != null) parts.push(`구글 ${region.demand.google}`);
                          return parts.length > 0 ? (
                            <span className="ml-1.5 tabular-nums">· 검색량 {parts.join("/")}</span>
                          ) : null;
                        })()}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[var(--muted)]">AI 추천 틈새</div>
                      <div className="tabular-nums text-3xl font-black" style={{ color }}>
                        {region.entryGapScore}
                        <span className="text-sm font-medium text-[var(--muted)]">/100</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-8">
                <h3 className="text-xs font-bold text-[var(--muted)] uppercase">
                  데이터 판정 근거 (GenRank 실측 지표)
                </h3>
                <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
                  {verdict.reasons.map((r, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-bold text-[var(--ok)]">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-[var(--line)] pt-3 md:col-span-4 md:border-t-0 md:border-l md:pt-0 md:pl-4">
                <h3 className="text-xs font-bold text-[var(--muted)] uppercase">
                  계약 전 확인 사항
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--muted)]">
                  {verdict.cautions.map((c, i) => (
                    <li key={i}>• {c}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* 2. Two-Axis Positioning Quadrant (Demand × Entrenchment) */}
          <MarketQuadrant regionA={verdict.regionA} regionB={verdict.regionB} />

          {/* 3. Three Reconciled Entry-Barrier Indicators */}
          <section className="print-break-avoid">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 className="text-lg font-bold tracking-tight">
                3대 AI 진입장벽 지표 대조 (4주 집계 {verdict.regionA.windowFrom} ~{" "}
                {verdict.regionA.windowTo}
                {verdict.regionB.windowFrom !== verdict.regionA.windowFrom ||
                verdict.regionB.windowTo !== verdict.regionA.windowTo
                  ? ` / B: ${verdict.regionB.windowFrom} ~ ${verdict.regionB.windowTo}`
                  : ""}
                )
              </h2>
              <span className="text-xs text-[var(--muted)]">
                틈새 지수 = 0.50×(100-고착도) + 0.35×분열도 + 0.15×변동성
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <MetricCompareBar
                label="① 기존 강자 고착도"
                hint={`4주 CR3(상위 3곳 점유율), 1위 언급률, 연속 1위 주수를 합산한 지표입니다. (HHI: ${verdict.regionA.hhiClassic} vs ${verdict.regionB.hhiClassic})`}
                valueA={verdict.regionA.entrenchmentScore}
                valueB={verdict.regionB.entrenchmentScore}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
                lowerIsBetter
              />
              <MetricCompareBar
                label="② AI 추천 분열도"
                hint="활성 AI 모델들이 서로 다른 가게를 추천하는 정도(1위 분산 + 상위 5곳 비겹침). 높을수록 파고들 틈이 큽니다."
                valueA={verdict.regionA.disagreementIndex}
                valueB={verdict.regionB.disagreementIndex}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
              />
              <MetricCompareBar
                label="③ 4주 상위 3곳 점유율 (CR3)"
                hint={`4주 가중 언급량 상위 3곳 합산 비중입니다. (실질 경쟁 강자: ${verdict.regionA.effectiveCompetitors}곳 vs ${verdict.regionB.effectiveCompetitors}곳)`}
                valueA={verdict.regionA.top3SharePct}
                valueB={verdict.regionB.top3SharePct}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
                unit="%"
                lowerIsBetter
              />
            </div>
          </section>

          {/* 3. Clickable Incumbent Top 6 Comparison */}
          <section className="print-break-avoid grid grid-cols-1 gap-4 lg:grid-cols-2">
            <IncumbentTable
              tag="후보 A"
              region={verdict.regionA}
              accentColor="var(--region-a)"
              onSelectEntity={(entity, region) => setAutopsyTarget({ entity, region })}
            />
            <IncumbentTable
              tag="후보 B"
              region={verdict.regionB}
              accentColor="var(--region-b)"
              onSelectEntity={(entity, region) => setAutopsyTarget({ entity, region })}
            />
          </section>

          {/* 4. Multi-Week History Bump Chart */}
          <HistoryBumpChart regionA={verdict.regionA} regionB={verdict.regionB} />

          {/* 5. Per-AI Citation Heatmap + Industry-Safe Playbook */}
          <CitationMatrix
            regionA={verdict.regionA}
            regionB={verdict.regionB}
            citationMatrix={compareData?.citationMatrix ?? []}
            citationMatrixWeek={compareData?.citationMatrixWeek ?? null}
            nationalBenchmarkDomains={compareData?.nationalBenchmarkDomains ?? []}
          />

          {/* 6. Verbatim AI Evidence Comparison */}
          <AiJuryPanel regionA={verdict.regionA} regionB={verdict.regionB} />

          {/* 7. Exact-Weight 90-Day Entry Simulator */}
          <EntrySimulator regionA={verdict.regionA} regionB={verdict.regionB} />
        </main>
      )}

      {/* Lazy On-Click Competitor Autopsy Drawer */}
      <EntityAutopsyDrawer
        target={autopsyTarget}
        regionNameBySlug={regionNameBySlug}
        weekKey={catalog?.latestCompletedWeek ?? null}
        onClose={() => setAutopsyTarget(null)}
      />

      {/* Footer with attribution & real quota telemetry */}
      <footer className="mt-12 border-t border-[var(--line)] pt-5 text-xs text-[var(--muted)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <strong className="text-[var(--ink)]">출처: GenRank.com</strong> · 한국어 지역 AI 추천
            지수(매주 일요일 00:00 KST 갱신) 기반 분석 도구입니다. 임대료·권리금·실제 매출은 별도
            확인하세요.
          </div>
          {telemetry && (
            <div className="tabular-nums flex flex-wrap items-center gap-2 text-[11px]">
              <span>
                캐시:{" "}
                {telemetry.totalSubRequests && telemetry.totalSubRequests > 1
                  ? `${telemetry.cacheHitCount ?? 0}/${telemetry.totalSubRequests} HIT`
                  : telemetry.cacheHit
                    ? "HIT"
                    : "LIVE"}
              </span>
              {telemetry.dailyRemaining !== null && (
                <span>
                  · 일간 {telemetry.dailyRemaining}
                  {telemetry.dailyLimit ? `/${telemetry.dailyLimit}` : ""}
                </span>
              )}
              {telemetry.monthlyRemaining !== null && (
                <span>
                  · 월간 {telemetry.monthlyRemaining}
                  {telemetry.monthlyLimit ? `/${telemetry.monthlyLimit}` : ""}
                </span>
              )}
              {telemetry.rateLimitRemaining !== null && (
                <span>· 분당 잔여 {telemetry.rateLimitRemaining}</span>
              )}
              {telemetry.isSundayGuard && (
                <span className="border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-amber-900">
                  일요일 보호 모드
                </span>
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

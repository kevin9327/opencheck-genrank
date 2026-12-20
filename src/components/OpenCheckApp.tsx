"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AiJuryPanel } from "./AiJuryPanel";
import { EntrySimulator } from "./EntrySimulator";
import type { ComparisonVerdict, QuotaTelemetry, RegionAnalysis } from "@/lib/types";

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
  totalRegions: number;
  totalCategories: number;
  categories: CatalogCategory[];
  regions: CatalogRegion[];
  presets: PresetPair[];
  telemetry: QuotaTelemetry;
}

interface CompareApiResponse {
  verdict: ComparisonVerdict;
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
    `- **측정 주**: ${regionA.weekStart} (4주 집계 ${regionA.windowFrom} ~ ${regionA.windowTo}, 방법론 v${regionA.methodologyVersion})`,
    `- **출처**: GenRank.com`,
    ``,
    `## 최종 판정`,
    `**${verdict.headline}**`,
    ...verdict.reasons.map((r) => `- ${r}`),
    ``,
    `## 핵심 진입장벽 지표`,
    `| 지표 | ${regionA.regionNameKo} | ${regionB.regionNameKo} |`,
    `|---|---|---|`,
    `| 종합 진입 유리도 (높을수록 유리) | ${regionA.entryOpportunityScore}점 (${regionA.entryGrade}) | ${regionB.entryOpportunityScore}점 (${regionB.entryGrade}) |`,
    `| AI 상권 독점도 HHI (낮을수록 유리) | ${regionA.hhiIndex} (TOP3 ${regionA.top3SharePct}%) | ${regionB.hhiIndex} (TOP3 ${regionB.top3SharePct}%) |`,
    `| 6개 AI 의견 분열도 (높을수록 틈새 큼) | ${regionA.disagreementIndex} (1위 ${regionA.distinctLeadersCount}곳) | ${regionB.disagreementIndex} (1위 ${regionB.distinctLeadersCount}곳) |`,
    `| 창업자 공략 가능 출처 비중 | ${regionA.citationOpennessPct}% | ${regionB.citationOpennessPct}% |`,
    ``,
    `## 개업 첫 30일 마케팅 채널 우선순위`,
    `### ${regionA.regionNameKo}`,
    ...regionA.marketingPriorities.map((p) => `- ${p}`),
    `### ${regionB.regionNameKo}`,
    ...regionB.marketingPriorities.map((p) => `- ${p}`),
    ``,
    `> 출처: GenRank.com (${regionA.weekStart} 에디션)`,
  ];
  return lines.join("\n");
}

function MetricCompareBar({
  label,
  hint,
  valueA,
  valueB,
  nameA,
  nameB,
  unit = "점",
  lowerIsBetter = false,
}: {
  label: string;
  hint: string;
  valueA: number;
  valueB: number;
  nameA: string;
  nameB: string;
  unit?: string;
  lowerIsBetter?: boolean;
}) {
  const aWins = lowerIsBetter ? valueA < valueB : valueA > valueB;
  const bWins = lowerIsBetter ? valueB < valueA : valueB > valueA;

  return (
    <div className="border border-[var(--line)] bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">{label}</h3>
        <span className="text-[11px] text-[var(--muted)]">
          {lowerIsBetter ? "낮을수록 신규 진입 유리" : "높을수록 신규 진입 유리"}
        </span>
      </div>
      <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>

      <div className="mt-4 space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--region-a)]">
              A · {nameA} {aWins ? "✓ 우위" : ""}
            </span>
            <span className="tabular-nums font-bold">
              {valueA}
              {unit}
            </span>
          </div>
          <div className="mt-1 h-2 w-full bg-stone-100">
            <div
              className="h-full bg-[var(--region-a)] transition-all"
              style={{ width: `${Math.max(2, Math.min(100, valueA))}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--region-b)]">
              B · {nameB} {bWins ? "✓ 우위" : ""}
            </span>
            <span className="tabular-nums font-bold">
              {valueB}
              {unit}
            </span>
          </div>
          <div className="mt-1 h-2 w-full bg-stone-100">
            <div
              className="h-full bg-[var(--region-b)] transition-all"
              style={{ width: `${Math.max(2, Math.min(100, valueB))}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function IncumbentTable({
  tag,
  region,
  accentColor,
}: {
  tag: string;
  region: RegionAnalysis;
  accentColor: string;
}) {
  return (
    <div className="border border-[var(--line)] bg-white p-4">
      <div className="flex items-baseline justify-between border-b border-[var(--line)] pb-2.5">
        <div>
          <span className="text-xs font-bold" style={{ color: accentColor }}>
            {tag}
          </span>
          <h3 className="text-base font-bold">
            {region.regionNameKo} 기존 추천 강자 TOP 6
          </h3>
        </div>
        <span className="tabular-nums text-xs text-[var(--muted)]">
          총 {region.totalEntities4w}곳 포착
        </span>
      </div>

      {region.incumbents.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--muted)]">
          이번 측정 주에 포착된 기존 추천 가게가 없습니다.
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] text-[11px] text-[var(--muted)]">
                <th className="py-2 pr-2 font-semibold">순위</th>
                <th className="py-2 pr-2 font-semibold">가게·브랜드</th>
                <th className="py-2 px-2 text-right font-semibold">이번 주 점수</th>
                <th className="py-2 px-2 text-right font-semibold">4주 언급률</th>
                <th className="py-2 pl-2 text-right font-semibold">평균 순위</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {region.incumbents.slice(0, 6).map((row) => (
                <tr key={row.id}>
                  <td className="tabular-nums py-2.5 pr-2 font-bold">{row.rank}</td>
                  <td className="py-2.5 pr-2 font-medium text-[var(--ink)]">
                    {row.name}
                  </td>
                  <td className="tabular-nums py-2.5 px-2 text-right font-semibold">
                    {row.currentWeekScore.toFixed(1)}
                  </td>
                  <td className="tabular-nums py-2.5 px-2 text-right">
                    {row.trials4w > 0
                      ? `${Math.round(row.inclusionRate4w * 100)}% (${row.mentions4w}/${row.trials4w})`
                      : "-"}
                  </td>
                  <td className="tabular-nums py-2.5 pl-2 text-right text-[var(--muted)]">
                    {row.meanRank4w !== null ? `${row.meanRank4w.toFixed(1)}위` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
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
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const runCompare = useCallback(
    async (leaf: string, a: string, b: string, pushUrl = true) => {
      if (!leaf || !a || !b) return;
      setCompareLoading(true);
      setCompareError(null);

      if (pushUrl && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("leaf", leaf);
        url.searchParams.set("a", a);
        url.searchParams.set("b", b);
        window.history.replaceState({}, "", url.toString());
      }

      try {
        const params = new URLSearchParams({ leaf, a, b });
        const res = await fetch(`/api/genrank/compare?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setCompareData(null);
          setCompareError({
            message: json.error ?? "상권 비교 데이터를 가져오지 못했습니다.",
            code: json.code,
            retryAfterSec: json.retryAfterSec,
          });
          return;
        }
        setCompareData(json as CompareApiResponse);
      } catch {
        setCompareData(null);
        setCompareError({
          message: "네트워크 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.",
          code: "NETWORK_ERROR",
        });
      } finally {
        setCompareLoading(false);
      }
    },
    []
  );

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch("/api/genrank/catalog");
      const json = await res.json();
      if (!res.ok) {
        setCatalogError({
          message: json.error ?? "상권 목록을 불러오지 못했습니다.",
          code: json.code,
          retryAfterSec: json.retryAfterSec,
        });
        return;
      }
      const data = json as CatalogData;
      setCatalog(data);

      // Hydrate from URL params if valid, else auto-run first preset so first screen is immediately informative
      const params =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const qLeaf = params.get("leaf");
      const qA = params.get("a");
      const qB = params.get("b");

      if (qLeaf && qA && qB) {
        setLeafKey(qLeaf);
        setRegionAId(qA);
        setRegionBId(qB);
        void runCompare(qLeaf, qA, qB, false);
      } else if (data.presets.length > 0) {
        const p = data.presets[0];
        setLeafKey(p.leafKey);
        setRegionAId(p.regionAId);
        setRegionBId(p.regionBId);
        void runCompare(p.leafKey, p.regionAId, p.regionBId, false);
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

  const selectedCategory = useMemo(
    () => catalog?.categories.find((c) => c.key === leafKey) ?? null,
    [catalog, leafKey]
  );

  const availableRegions = useMemo(() => {
    if (!catalog || !selectedCategory) return [];
    const allowed = new Set(selectedCategory.regionIds);
    return catalog.regions.filter((r) => allowed.has(r.id));
  }, [catalog, selectedCategory]);

  const handleCategoryChange = (nextLeaf: string) => {
    setLeafKey(nextLeaf);
    if (!catalog) return;
    const cat = catalog.categories.find((c) => c.key === nextLeaf);
    if (!cat) return;
    const allowed = new Set(cat.regionIds);
    const list = catalog.regions.filter((r) => allowed.has(r.id));
    const nextA = allowed.has(regionAId) ? regionAId : list[0]?.id ?? "";
    const nextB =
      allowed.has(regionBId) && regionBId !== nextA
        ? regionBId
        : list.find((r) => r.id !== nextA)?.id ?? "";
    setRegionAId(nextA);
    setRegionBId(nextB);
  };

  const handleCopyMarkdown = async () => {
    if (!compareData) return;
    const md = buildMarkdownReport(compareData.verdict);
    await navigator.clipboard.writeText(md);
    setCopyStatus("판정서 마크다운이 복사되었습니다.");
    setTimeout(() => setCopyStatus(null), 2500);
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    await navigator.clipboard.writeText(window.location.href);
    setCopyStatus("비교 공유 링크가 복사되었습니다.");
    setTimeout(() => setCopyStatus(null), 2500);
  };

  const verdict = compareData?.verdict ?? null;
  const telemetry = compareData?.telemetry ?? catalog?.telemetry ?? null;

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
              권리금 계약 전 후보 동네 두 곳을 올려, 기존 가게들이 6개 AI 추천을 얼마나 독점하고
              있는지(HHI)·AI 의견이 어디서 갈리는지·어떤 출처 채널을 뚫어야 하는지 3분 만에
              판정합니다.
            </p>
          </div>

          <div className="flex flex-col items-start gap-1 text-xs sm:items-end">
            <span className="border border-[var(--ink)] bg-white px-2.5 py-1 font-semibold">
              출처: GenRank.com
            </span>
            <span className="tabular-nums text-[var(--muted)]">
              측정 주:{" "}
              {verdict?.regionA.weekStart ?? catalog?.latestCompletedWeek ?? "확인 중"}
              {verdict ? ` · 방법론 v${verdict.regionA.methodologyVersion}` : ""}
            </span>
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
            {catalogError.retryAfterSec ? (
              <p className="mt-1 text-xs text-amber-800">
                권장 재시도 대기 시간: 약 {catalogError.retryAfterSec}초
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void loadCatalog()}
              className="mt-3 min-h-[40px] border border-amber-900 bg-white px-4 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              다시 불러오기
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs font-semibold text-[var(--muted)]">
                전국 {catalog?.totalRegions ?? 0}개 실측 지역 · {catalog?.totalCategories ?? 0}개
                업종 데이터 연동 중
              </div>
              {catalog && catalog.presets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                    바로 비교:
                  </span>
                  {catalog.presets.map((p) => (
                    <button
                      key={`${p.leafKey}-${p.regionAId}-${p.regionBId}`}
                      type="button"
                      onClick={() => {
                        setLeafKey(p.leafKey);
                        setRegionAId(p.regionAId);
                        setRegionBId(p.regionBId);
                        void runCompare(p.leafKey, p.regionAId, p.regionBId);
                      }}
                      className="min-h-[34px] border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 text-xs font-medium hover:border-[var(--ink)] hover:bg-stone-100"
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
              className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12"
            >
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  1. 창업 업종 ({filteredCategories.length}개)
                </label>
                <input
                  type="text"
                  value={categoryQuery}
                  onChange={(e) => setCategoryQuery(e.target.value)}
                  placeholder="업종 검색 (예: 카페, 치과, 필라테스)"
                  className="mt-1 min-h-[38px] w-full border border-[var(--line)] bg-[var(--paper)] px-2.5 text-xs focus:border-[var(--ink)] focus:outline-none"
                />
                <select
                  aria-label="창업 업종 선택"
                  value={leafKey}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full border border-[var(--line-strong)] bg-white px-2.5 text-sm font-medium focus:border-[var(--ink)] focus:outline-none"
                >
                  {filteredCategories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.nameKo} ({c.regionCount}개 지역)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-[var(--region-a)]">
                  2. 후보 상권 A
                </label>
                <select
                  aria-label="후보 상권 A 선택"
                  value={regionAId}
                  onChange={(e) => setRegionAId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full border border-[var(--region-a)] bg-white px-2.5 text-sm font-medium focus:outline-none md:mt-[46px]"
                >
                  {availableRegions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nameKo}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end justify-center md:col-span-1">
                <button
                  type="button"
                  title="상권 A와 B 바꾸기"
                  onClick={() => {
                    const prevA = regionAId;
                    setRegionAId(regionBId);
                    setRegionBId(prevA);
                  }}
                  className="min-h-[42px] w-full border border-[var(--line-strong)] bg-[var(--paper)] text-sm font-bold hover:bg-stone-100"
                >
                  ⇄
                </button>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-[var(--region-b)]">
                  3. 후보 상권 B
                </label>
                <select
                  aria-label="후보 상권 B 선택"
                  value={regionBId}
                  onChange={(e) => setRegionBId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full border border-[var(--region-b)] bg-white px-2.5 text-sm font-medium focus:outline-none md:mt-[46px]"
                >
                  {availableRegions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nameKo}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end md:col-span-1">
                <button
                  type="submit"
                  disabled={compareLoading || !leafKey || !regionAId || !regionBId || regionAId === regionBId}
                  className="min-h-[42px] w-full bg-[var(--ink)] px-3 text-sm font-bold text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-300"
                >
                  {compareLoading ? "분석 중" : "판정"}
                </button>
              </div>
            </form>

            {regionAId && regionAId === regionBId && (
              <p className="mt-2 text-xs text-red-700">
                서로 다른 두 상권을 선택해 주세요.
              </p>
            )}
          </>
        )}
      </section>

      {/* Stale warning if GenRank returned X-GenRank-Stale */}
      {telemetry?.staleAt && (
        <div className="mt-4 border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          안내: GenRank.com 지수 갱신 중으로 이전 확정 캐시 응답(
          {new Date(telemetry.staleAt).toLocaleString("ko-KR")})을 표시하고 있습니다.
        </div>
      )}

      {/* Compare Error State */}
      {compareError && (
        <div className="mt-6 border-l-4 border-l-red-700 bg-red-50 p-4 text-sm">
          <p className="font-bold text-red-950">
            상권 비교 실패 ({compareError.code ?? "ERROR"})
          </p>
          <p className="mt-1 text-red-900">{compareError.message}</p>
          {compareError.retryAfterSec ? (
            <p className="mt-1 text-xs text-red-800">
              {compareError.retryAfterSec}초 후 다시 시도할 수 있습니다.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void runCompare(leafKey, regionAId, regionBId)}
            className="mt-3 min-h-[38px] border border-red-900 bg-white px-3 text-xs font-semibold text-red-950 hover:bg-red-100"
          >
            다시 시도
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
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

      {/* Main Verdict Dossier */}
      {!compareLoading && verdict && (
        <main className="mt-6 space-y-8">
          {/* 1. Final Verdict Banner */}
          <section className="print-break-avoid border-2 border-[var(--ink)] bg-white p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="bg-[var(--ink)] px-2 py-0.5 text-white">
                    최종 상권 판정서
                  </span>
                  <span className="text-[var(--muted)]">
                    업종: {verdict.regionA.leafNameKo}
                  </span>
                  <span className="text-[var(--muted)]">
                    · 측정 주: {verdict.regionA.weekStart}
                  </span>
                </div>
                <h2 className="mt-2.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                  {verdict.headline}
                </h2>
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
                  onClick={() => void handleCopyMarkdown()}
                  className="min-h-[38px] border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-xs font-semibold hover:bg-stone-100"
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

            {copyStatus && (
              <p className="mt-2 text-xs font-semibold text-[var(--ok)]">{copyStatus}</p>
            )}

            {/* Score Summary Strip */}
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
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold" style={{ color }}>
                          후보 {key}
                        </span>
                        {isWinner && (
                          <span className="bg-[var(--ok)] px-1.5 py-0.5 text-[11px] font-bold text-white">
                            신규 진입 유리
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-lg font-extrabold">{region.regionNameKo}</div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        판정 등급: <strong className="text-[var(--ink)]">{region.entryGrade}</strong>{" "}
                        · 활성 AI {region.activeModelCount}곳
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[var(--muted)]">진입 유리도</div>
                      <div className="tabular-nums text-3xl font-black" style={{ color }}>
                        {region.entryOpportunityScore}
                        <span className="text-sm font-medium text-[var(--muted)]">/100</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Data-backed reasons & cautions */}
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

          {/* 2. Three Entry-Barrier Indicators */}
          <section className="print-break-avoid">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 className="text-lg font-bold tracking-tight">
                3대 진입장벽 지표 대조 (4주 집계 {verdict.regionA.windowFrom} ~{" "}
                {verdict.regionA.windowTo})
              </h2>
              <span className="text-xs text-[var(--muted)]">
                산출식: 0.45×(100-독점도) + 0.35×분열도 + 0.20×출처 개방도
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <MetricCompareBar
                label="① 상위 3곳 점유율 (CR3)"
                hint={`기존 강자 TOP 3가 4주 AI 언급량을 차지하는 비중입니다. 낮을수록 신규 진입에 유리합니다 (정규화 HHI: ${verdict.regionA.regionNameKo} ${verdict.regionA.hhiIndex} · ${verdict.regionB.regionNameKo} ${verdict.regionB.hhiIndex}).`}
                valueA={verdict.regionA.top3SharePct}
                valueB={verdict.regionB.top3SharePct}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
                unit="%"
                lowerIsBetter
              />
              <MetricCompareBar
                label="② 6개 AI 의견 분열도"
                hint="네이버·ChatGPT·Claude·구글이 서로 다른 가게를 추천하는 정도. 높을수록 특정 AI부터 먼저 뚫을 틈새가 큽니다."
                valueA={verdict.regionA.disagreementIndex}
                valueB={verdict.regionB.disagreementIndex}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
                unit="점"
              />
              <MetricCompareBar
                label="③ 공략 가능 출처 비중"
                hint="언론·공공문서가 아니라 플레이스·블로그·SNS·당근 등 창업자가 직접 운영 가능한 출처의 인용 비중입니다."
                valueA={verdict.regionA.citationOpennessPct}
                valueB={verdict.regionB.citationOpennessPct}
                nameA={verdict.regionA.regionNameKo}
                nameB={verdict.regionB.regionNameKo}
                unit="%"
              />
            </div>
          </section>

          {/* 3. Incumbent Top 6 Comparison */}
          <section className="print-break-avoid grid grid-cols-1 gap-4 lg:grid-cols-2">
            <IncumbentTable
              tag="후보 A"
              region={verdict.regionA}
              accentColor="var(--region-a)"
            />
            <IncumbentTable
              tag="후보 B"
              region={verdict.regionB}
              accentColor="var(--region-b)"
            />
          </section>

          {/* 4. Citation Barrier Map & First 30-Day Marketing Playbook */}
          <section className="print-break-avoid border-t border-[var(--line)] pt-8">
            <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
              Citation Barrier Map · First 30-Day Playbook
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-tight">
              AI가 실제로 긁어오는 출처 장벽 & 개업 첫 30일 마케팅 배분
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              두 후보 상권의 6개 AI 답변에서 실제로 인용된 URL 도메인을 분석해, 개업 직후 어디에
              홍보 예산을 써야 AI 추천에 빨리 오르는지 비교합니다.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {[
                {
                  tag: "후보 A",
                  region: verdict.regionA,
                  color: "var(--region-a)",
                },
                {
                  tag: "후보 B",
                  region: verdict.regionB,
                  color: "var(--region-b)",
                },
              ].map(({ tag, region, color }) => (
                <div
                  key={region.regionId}
                  className="border border-[var(--line)] bg-white p-5"
                >
                  <div className="flex items-baseline justify-between border-b border-[var(--line)] pb-2.5">
                    <div>
                      <span className="text-xs font-bold" style={{ color }}>
                        {tag}
                      </span>
                      <h3 className="text-base font-bold">{region.regionNameKo} 출처 구조</h3>
                    </div>
                    <span className="tabular-nums text-xs text-[var(--muted)]">
                      이번 주 인용 {region.totalCitations}건
                    </span>
                  </div>

                  {/* Citation types bar list */}
                  <div className="mt-4 space-y-2.5">
                    {region.citationTypes.length === 0 ? (
                      <p className="text-xs text-[var(--muted)]">
                        이번 주 인용 출처 URL이 집계되지 않았습니다.
                      </p>
                    ) : (
                      region.citationTypes.slice(0, 5).map((ct) => {
                        const pct = Math.round(ct.share * 100);
                        return (
                          <div key={ct.type}>
                            <div className="flex justify-between text-xs">
                              <span className="font-medium">{ct.labelKo}</span>
                              <span className="tabular-nums font-semibold">
                                {pct}% ({ct.count}건)
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full bg-stone-100">
                              <div
                                className="h-full"
                                style={{
                                  width: `${Math.max(2, pct)}%`,
                                  backgroundColor: color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Top cited domains */}
                  {region.topDomains.length > 0 && (
                    <div className="mt-4 border-t border-[var(--line)] pt-3">
                      <div className="text-xs font-semibold text-[var(--muted)]">
                        최다 인용 도메인 TOP 5
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {region.topDomains.slice(0, 5).map((d) => (
                          <span
                            key={d.domain}
                            className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-xs"
                          >
                            {d.domain}{" "}
                            <strong className="tabular-nums">
                              {Math.round(d.share * 100)}%
                            </strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Concrete 30-day founder action items */}
                  <div className="mt-4 border-t border-[var(--line)] pt-3">
                    <div className="text-xs font-bold">개업 첫 30일 실행 우선순위</div>
                    <ol className="mt-1.5 space-y-1 text-xs leading-relaxed text-stone-700">
                      {region.marketingPriorities.map((item, idx) => (
                        <li key={idx}>
                          {idx + 1}. {item}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 5. 6-AI Jury Verbatim Evidence */}
          <AiJuryPanel regionA={verdict.regionA} regionB={verdict.regionB} />

          {/* 6. Interactive 90-Day Entry Simulator */}
          <EntrySimulator regionA={verdict.regionA} regionB={verdict.regionB} />
        </main>
      )}

      {/* Footer Attribution & Quota Telemetry */}
      <footer className="mt-12 border-t border-[var(--line-strong)] pt-5 pb-8 text-xs text-[var(--muted)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <strong className="text-[var(--ink)]">출처: GenRank.com</strong> · 한국어 지역 AI 추천
            지수(매주 일요일 00:00 KST 갱신) 기반 실측 분석 도구. 본 판정서는 상권 의사결정 참고
            자료이며 GenRank.com이 특정 업체를 보증하지 않습니다.
          </div>
          {telemetry && (
            <div className="tabular-nums flex flex-wrap items-center gap-2 text-[11px]">
              <span>캐시: {telemetry.cacheHit ? "HIT (호출 절약)" : "LIVE"}</span>
              {telemetry.dailyRemaining !== null && telemetry.dailyLimit !== null && (
                <span>
                  · 일간 잔여 {telemetry.dailyRemaining}/{telemetry.dailyLimit}
                </span>
              )}
              {telemetry.isSundayGuard && (
                <span className="border border-stone-400 px-1.5 py-0.5 font-semibold text-stone-700">
                  일요일 쿼터 보호 모드
                </span>
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

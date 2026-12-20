"use client";

import { useState } from "react";
import type { EntityScoreRow, EntitySearchItem, RegionAnalysis } from "@/lib/types";

interface StoreSearchPanelProps {
  regionA: RegionAnalysis | null;
  regionB: RegionAnalysis | null;
  onSelectEntity: (entity: EntityScoreRow, region: RegionAnalysis | null, regionIdOverride?: string | null) => void;
}

export function StoreSearchPanel({
  regionA,
  regionB,
  onSelectEntity,
}: StoreSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "a" | "b">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<EntitySearchItem[] | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("가게명·병원명·브랜드를 입력해 주세요.");
      return;
    }

    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ q: trimmed });
    if (scope === "a" && regionA) params.set("regionId", regionA.regionId);
    if (scope === "b" && regionB) params.set("regionId", regionB.regionId);

    try {
      const res = await fetch(`/api/genrank/search?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "가게 검색 중 오류가 발생했습니다.");
        setResults(null);
        return;
      }
      setResults((json.entities ?? []) as EntitySearchItem[]);
    } catch {
      setError("네트워크 오류로 검색하지 못했습니다.");
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  const handlePick = (item: EntitySearchItem) => {
    const matchedRegion =
      item.region_id && regionA?.regionId === item.region_id
        ? regionA
        : item.region_id && regionB?.regionId === item.region_id
          ? regionB
          : null;

    const scoreRow: EntityScoreRow = {
      rank: 0,
      rank4w: 0,
      id: item.id,
      slug: item.slug,
      name: item.name,
      currentWeekScore: 0,
      weightedShare4w: 0,
      mentions4w: item.score_summary?.mentions_4w ?? 0,
      trials4w: item.score_summary?.trials_4w ?? 0,
      inclusionRate4w: item.score_summary?.inclusion_rate_4w ?? 0,
      meanRank4w: null,
      modelRanks: {},
      modelMentions4w: {},
    };
    onSelectEntity(scoreRow, matchedRegion, item.region_id ?? null);
  };

  return (
    <section className="no-print mt-4 border border-[var(--line)] bg-white p-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <h2 className="text-sm font-bold tracking-tight">
            내 가게 · 양도양수 매물 AI 진단
          </h2>
          <p className="text-xs text-[var(--muted)]">
            인수하려는 매물이나 기존 운영 중인 가게 이름을 검색하면 6개 AI 빈틈 채널과 인용 출처를 즉시 부검합니다. (초기 로딩 API 0회)
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void handleSearch(e)} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="store-search-input"
          name="storeQuery"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="가게명·병원명·브랜드 검색 (예: 어퍼앤언더, 프릳츠, 강남레옹치과)"
          aria-label="내 가게 또는 양도양수 매물 검색"
          className="min-h-[40px] flex-1 border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-xs focus:border-[var(--ink)] focus:outline-none"
        />
        <select
          id="store-search-scope"
          name="storeScope"
          aria-label="검색 지역 범위"
          value={scope}
          onChange={(e) => setScope(e.target.value as "all" | "a" | "b")}
          className="min-h-[40px] border border-[var(--line-strong)] bg-white px-2.5 text-xs font-medium focus:border-[var(--ink)] focus:outline-none"
        >
          <option value="all">전체 지역</option>
          {regionA && <option value="a">{regionA.regionNameKo} 중심</option>}
          {regionB && <option value="b">{regionB.regionNameKo} 중심</option>}
        </select>
        <button
          type="submit"
          disabled={loading}
          className="min-h-[40px] bg-[var(--ink)] px-4 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {loading ? "검색 중…" : "진단 검색"}
        </button>
      </form>

      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}

      {results && (
        <div className="mt-3 border-t border-[var(--line)] pt-2.5">
          {results.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              일치하는 가게가 없습니다. 지점명을 빼거나 핵심 상호명만 입력해 보세요.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {results.map((item) => {
                const trials = item.score_summary?.trials_4w ?? 0;
                const mentions = item.score_summary?.mentions_4w ?? 0;
                const rate =
                  typeof item.score_summary?.inclusion_rate_4w === "number"
                    ? Math.round(item.score_summary.inclusion_rate_4w * 100)
                    : null;
                const catLabel = item.categories?.[0]?.name_ko ?? item.type ?? null;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => handlePick(item)}
                        className="truncate text-left text-xs font-bold text-[var(--ink)] underline decoration-stone-300 underline-offset-2 hover:text-stone-600"
                      >
                        {item.name}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                        {catLabel && (
                          <span className="border border-[var(--line)] bg-[var(--paper)] px-1.5 py-0.5 text-[10px]">
                            {catLabel}
                          </span>
                        )}
                        {item.region_id && (
                          <span className="text-[10px] font-medium text-stone-700">
                            지역 지점
                          </span>
                        )}
                        {item.aliases && item.aliases.length > 1 && (
                          <span className="truncate">별칭: {item.aliases.slice(0, 2).join(", ")}</span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="tabular-nums text-xs font-semibold">
                        {rate !== null ? `언급 ${rate}%` : "-"}
                      </div>
                      <div className="tabular-nums text-[10px] text-[var(--muted)]">
                        {trials > 0 ? `${mentions}/${trials}회` : "측정 대기"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

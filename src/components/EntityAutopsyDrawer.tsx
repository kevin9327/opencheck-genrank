"use client";

import { useEffect, useState } from "react";
import { shortModelName } from "@/lib/analytics";
import type { EntityOverviewResponse, EntityScoreRow, RegionAnalysis } from "@/lib/types";

interface EntityAutopsyDrawerProps {
  target: {
    entity: EntityScoreRow;
    region: RegionAnalysis | null;
    regionIdOverride?: string | null;
  } | null;
  regionNameBySlug?: Record<string, string>;
  weekKey?: string | null;
  onClose: () => void;
}

export function EntityAutopsyDrawer({
  target,
  regionNameBySlug,
  weekKey,
  onClose,
}: EntityAutopsyDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<EntityOverviewResponse | null>(null);

  useEffect(() => {
    if (!target) {
      setOverview(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setOverview(null);

    const params = new URLSearchParams({
      id: target.entity.id,
    });
    const effectiveRegionId = target.regionIdOverride ?? target.region?.regionId ?? null;
    if (effectiveRegionId) params.set("regionId", effectiveRegionId);
    if (weekKey) params.set("w", weekKey);

    fetch(`/api/genrank/entity?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error ?? "가게 상세 정보를 불러오지 못했습니다.");
        }
        setOverview(json.overview as EntityOverviewResponse);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        setError((err as Error).message || "조회에 실패했습니다.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [target, weekKey]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  if (!target) return null;

  const { entity, region } = target;
  const parent = overview?.entity.parent;
  const isFranchise =
    parent && parent.name && parent.name.trim() !== overview?.entity.name.trim();
  const headerRegion =
    region?.regionNameKo ?? overview?.entity.region?.name_ko ?? "전국 통합";
  const displayScore =
    entity.currentWeekScore > 0
      ? entity.currentWeekScore.toFixed(1)
      : overview?.regions?.[0]?.score !== undefined
        ? overview.regions[0].score.toFixed(1)
        : "-";
  const displayMeanRank =
    entity.meanRank4w !== null
      ? `${entity.meanRank4w.toFixed(1)}위`
      : overview?.questions?.[0]?.mean_rank != null
        ? `${overview.questions[0].mean_rank.toFixed(1)}위`
        : "-";

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label={`${entity.name} 경쟁사 상세 분석`}
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-md overflow-y-auto border-l border-[var(--ink)] bg-[var(--paper)] p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[var(--line)] pb-3">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
              Competitor Autopsy · {headerRegion}
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold">{entity.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] border border-[var(--line-strong)] bg-white text-sm font-bold hover:bg-stone-100"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* Summary metrics already in memory */}
        <div className="mt-4 grid grid-cols-3 gap-2 border border-[var(--line)] bg-white p-3 text-center">
          <div>
            <div className="text-[11px] text-[var(--muted)]">
              {entity.currentWeekScore > 0 ? "이번 주 점수" : "최고 지역 점수"}
            </div>
            <div className="tabular-nums text-base font-bold">{displayScore}</div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--muted)]">4주 언급률</div>
            <div className="tabular-nums text-base font-bold">
              {Math.round(entity.inclusionRate4w * 100)}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--muted)]">4주 평균 순위</div>
            <div className="tabular-nums text-base font-bold">{displayMeanRank}</div>
          </div>
        </div>

        {loading && (
          <div className="mt-4 space-y-3">
            <div className="h-20 animate-pulse border border-[var(--line)] bg-white" />
            <div className="h-24 animate-pulse border border-[var(--line)] bg-white" />
          </div>
        )}

        {error && (
          <div className="mt-4 border-l-4 border-l-red-700 bg-red-50 p-3 text-xs text-red-900">
            {error}
          </div>
        )}

        {!loading && overview && (
          <div className="mt-4 space-y-4">
            <div className="border border-[var(--line)] bg-white p-3.5 text-xs leading-relaxed">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[var(--ink)]">유형 진단</span>
                <span
                  className={`px-1.5 py-0.5 text-[11px] font-semibold ${
                    isFranchise
                      ? "bg-amber-100 text-amber-950"
                      : "bg-stone-100 text-stone-800"
                  }`}
                >
                  {isFranchise
                    ? `네트워크/본사 소속 (${parent.name})`
                    : "독립·단독 브랜드로 분류"}
                </span>
              </div>
              {overview.entity.description && (
                <p className="mt-2 text-stone-700">{overview.entity.description}</p>
              )}
              {overview.entity.aliases && overview.entity.aliases.length > 1 && (
                <p className="mt-2 text-[11px] text-[var(--muted)]">
                  AI가 묶은 별칭: {overview.entity.aliases.slice(0, 5).join(", ")}
                </p>
              )}
            </div>

            {(() => {
              const matchedQ = region
                ? overview.questions?.find((q) => q.slug === region.questionSlug)
                : overview.questions?.[0];
              const activeModelIds = new Set(region?.models.map((m) => m.modelId) ?? []);
              const models = (matchedQ?.models ?? []).filter(
                (m) => activeModelIds.size === 0 || activeModelIds.has(m.model_id) || m.trials >= 2
              );
              if (models.length === 0) return null;
              return (
                <div className="border border-[var(--line)] bg-white p-3.5">
                  <h3 className="text-xs font-bold">
                    AI별 4주 언급률 — 이 가게의 빈틈 채널
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                    언급이 0회 또는 낮은 AI 채널이 신규 매장이 먼저 파고들기 유리한 지점입니다.
                  </p>
                  <ul className="mt-2.5 space-y-2 text-xs">
                    {models.map((m) => {
                      const pct = m.trials > 0 ? Math.round((m.mentions / m.trials) * 100) : 0;
                      const isBlindSpot = m.mentions === 0;
                      const isRetired =
                        (activeModelIds.size > 0 && !activeModelIds.has(m.model_id)) ||
                        /bing-copilot|google-ai-mode/i.test(m.model_id) ||
                        m.trials <= 1;
                      return (
                        <li key={m.model_id}>
                          <div className="flex items-center justify-between">
                            <span className="font-medium">
                              {shortModelName(m.model_id)}
                              {isBlindSpot && !isRetired && (
                                <span className="ml-1.5 bg-emerald-100 px-1 py-0.5 text-[10px] font-bold text-emerald-900">
                                  빈틈
                                </span>
                              )}
                              {isRetired && (
                                <span className="ml-1.5 bg-stone-200 px-1 py-0.5 text-[10px] font-medium text-stone-700">
                                  과거 패널
                                </span>
                              )}
                            </span>
                            <span className="tabular-nums text-[11px] text-[var(--muted)]">
                              {m.mentions}/{m.trials}회
                              {m.mean_rank !== null ? ` · 평균 ${m.mean_rank.toFixed(1)}위` : ""}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-stone-100">
                            <div
                              className={`h-full ${isBlindSpot && !isRetired ? "bg-emerald-500/25" : "bg-[var(--ink)]"}`}
                              style={{ width: `${Math.max(isBlindSpot ? 100 : 4, pct)}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()}

            {overview.regions && overview.regions.length > 0 && (
              <div className="border border-[var(--line)] bg-white p-3.5">
                <h3 className="text-xs font-bold">측정된 지역 순위 현황</h3>
                <ul className="mt-2 divide-y divide-[var(--line)] text-xs">
                  {overview.regions.slice(0, 6).map((r) => (
                    <li
                      key={`${r.region_id}-${r.category_key}`}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span className="text-stone-700">
                        {regionNameBySlug?.[r.region_slug] ?? r.region_slug}
                      </span>
                      <span className="tabular-nums font-semibold">
                        {r.rank}위 · 점수 {r.score.toFixed(1)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {overview.co_mentions && overview.co_mentions.length > 0 && (
              <div className="border border-[var(--line)] bg-white p-3.5">
                <h3 className="text-xs font-bold">함께 자주 언급되는 직접 경쟁사</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {overview.co_mentions.slice(0, 8).map((cm, idx) => (
                    <span
                      key={`${cm.id ?? cm.entity_id ?? idx}`}
                      className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-xs"
                    >
                      {cm.name}
                      {typeof cm.answers === "number" && cm.answers > 0 && (
                        <strong className="ml-1 tabular-nums text-[var(--muted)]">
                          ({cm.answers})
                        </strong>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {overview.sources && overview.sources.length > 0 && (
              <div className="border border-[var(--line)] bg-white p-3.5">
                <h3 className="text-xs font-bold">이 가게를 언급한 주요 출처</h3>
                <ul className="mt-2 space-y-1 text-xs">
                  {overview.sources.slice(0, 6).map((s, idx) => {
                    const cnt = s.answers ?? s.responses ?? s.count ?? 0;
                    return (
                      <li key={`${s.domain}-${idx}`} className="flex justify-between">
                        <span>{s.domain}</span>
                        <span className="tabular-nums text-[var(--muted)]">
                          응답 {cnt}건
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}

        <p className="mt-6 text-[11px] text-[var(--muted)]">
          출처: GenRank.com · 가게 상세 정보는 클릭 시에만 지연 조회(캐시 12~24시간)되어 초기 로딩
          API 쿼터를 소비하지 않습니다.
        </p>
      </div>
    </div>
  );
}

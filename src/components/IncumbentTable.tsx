"use client";

import type { EntityScoreRow, RegionAnalysis } from "@/lib/types";

interface IncumbentTableProps {
  tag: string;
  region: RegionAnalysis;
  accentColor: string;
  onSelectEntity: (entity: EntityScoreRow, region: RegionAnalysis) => void;
}

export function IncumbentTable({
  tag,
  region,
  accentColor,
  onSelectEntity,
}: IncumbentTableProps) {
  const newEntrantIds = new Set(
    region.history?.series.filter((s) => s.isNewEntrant).map((s) => s.entityId) ?? []
  );

  return (
    <div className="border border-[var(--line)] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-2.5">
        <div>
          <span className="text-xs font-bold" style={{ color: accentColor }}>
            {tag}
          </span>
          <h3 className="text-base font-bold">
            {region.regionNameKo} 기존 추천 강자 TOP 6
          </h3>
        </div>
        <div className="text-right text-[11px] text-[var(--muted)]">
          <div className="tabular-nums">
            총 {region.totalEntities4w}곳 · 실질 경쟁{" "}
            <strong className="text-[var(--ink)]">{region.effectiveCompetitors}곳</strong>
          </div>
          <div className="tabular-nums">
            HHI {region.hhiClassic.toLocaleString("ko-KR")} ({region.hhiBand})
          </div>
        </div>
      </div>

      {region.incumbents.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--muted)]">
          이번 측정 주에 포착된 기존 추천 가게가 없습니다.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[11px] text-[var(--muted)]">
            가게 이름을 누르면 본사·프랜차이즈 여부와 타 지역 점령 현황을 즉시 조회합니다.
          </p>
          <div className="mt-1.5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[11px] text-[var(--muted)]">
                  <th className="py-2 pr-2 font-semibold">순위</th>
                  <th className="py-2 pr-2 font-semibold">가게·브랜드</th>
                  <th className="py-2 px-2 text-right font-semibold">1주 점수</th>
                  <th className="py-2 px-2 text-right font-semibold">4주 언급률</th>
                  <th className="py-2 pl-2 text-right font-semibold">평균 순위</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {region.incumbents.slice(0, 6).map((row) => {
                  const isNew = newEntrantIds.has(row.id);
                  return (
                    <tr key={row.id} className="hover:bg-stone-50">
                      <td className="tabular-nums py-2.5 pr-2 font-bold">
                        {row.rank}
                        {row.rank4w !== row.rank && (
                          <span className="ml-1 text-[10px] font-normal text-[var(--muted)]">
                            (4주 {row.rank4w})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-2">
                        <button
                          type="button"
                          onClick={() => onSelectEntity(row, region)}
                          className="text-left font-medium text-[var(--ink)] underline decoration-stone-300 underline-offset-2 hover:text-stone-600"
                        >
                          {row.name}
                        </button>
                        {isNew && (
                          <span className="ml-1.5 border border-[var(--ok)] px-1 py-0.5 text-[10px] font-semibold text-[var(--ok)]">
                            신규진입
                          </span>
                        )}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

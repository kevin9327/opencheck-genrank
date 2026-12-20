"use client";

import { formatDisplayDomain } from "@/lib/analytics";
import { getPlaybookDomainLabel } from "@/lib/playbooks";
import type { CitationMatrixRow, RegionAnalysis } from "@/lib/types";

interface CitationMatrixProps {
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
  citationMatrix: CitationMatrixRow[];
  citationMatrixWeek: string | null;
  nationalBenchmarkDomains: Array<{
    domain: string;
    type: string;
    responses: number;
    questions: number;
  }>;
}

function heatBg(pct: number): string {
  if (pct >= 70) return "#141413";
  if (pct >= 45) return "#44403c";
  if (pct >= 20) return "#a8a29e";
  if (pct > 0) return "#e7e5e4";
  return "#faf9f6";
}

function heatText(pct: number): string {
  return pct >= 45 ? "#ffffff" : "#141413";
}

export function CitationMatrix({
  regionA,
  regionB,
  citationMatrix,
  citationMatrixWeek,
  nationalBenchmarkDomains,
}: CitationMatrixProps) {
  const modelHeaders = citationMatrix[0]?.cells ?? [];
  const hasNationalDelta = citationMatrix.some((r) => typeof r.deltaVsNationalPct === "number");
  const playbookLabel = getPlaybookDomainLabel(regionA.playbookDomain);

  return (
    <section className="print-break-avoid border-t border-[var(--line)] pt-8">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
            Citation Barrier Map · First 30-Day Playbook
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">
            출처 장벽 · AI별 인용 의존도 & 개업 30일 실행안
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            링크 단순 합산이 아니라 GenRank 공식 기준(<strong>해당 유형을 1번 이상 인용한 응답 ÷ 전체 응답</strong>)으로
            실제 채널 영향력을 계산합니다.
          </p>
        </div>
        <span className="shrink-0 border border-[var(--line-strong)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--ink)]">
          업종 맞춤: {playbookLabel}
        </span>
      </div>

      {/* Compliance note for medical etc. */}
      {regionA.complianceNote && (
        <div className="mt-4 border-l-4 border-l-amber-600 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950">
          <strong>법령 유의사항:</strong> {regionA.complianceNote}
        </div>
      )}

      {/* Region A vs B distinct-answer citation breakdown */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[
          {
            tag: "후보 A",
            region: regionA,
            color: "var(--region-a)",
          },
          {
            tag: "후보 B",
            region: regionB,
            color: "var(--region-b)",
          },
        ].map(({ tag, region, color }) => (
          <div key={region.regionId} className="border border-[var(--line)] bg-white p-4">
            <div className="flex items-baseline justify-between border-b border-[var(--line)] pb-2">
              <div>
                <span className="text-xs font-bold" style={{ color }}>
                  {tag}
                </span>
                <h3 className="text-base font-bold">{region.regionNameKo} 출처 구조</h3>
              </div>
              <span className="tabular-nums text-xs text-[var(--muted)]">
                응답 {region.totalAnsweredModels}건 · 고유 URL {region.totalCitations}건
              </span>
            </div>

            {region.citationTypes.length === 0 ? (
              <p className="py-4 text-xs text-[var(--muted)]">
                인용 URL이 집계되지 않은 지역입니다.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {region.citationTypes.slice(0, 5).map((ct) => (
                  <div key={ct.type}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">
                        {ct.labelKo}
                        {!ct.accessible && (
                          <span className="ml-1 text-[10px] text-[var(--muted)]">(외부/기타)</span>
                        )}
                      </span>
                      <span className="tabular-nums text-[var(--muted)]">
                        <strong className="text-[var(--ink)]">{Math.round(ct.share * 100)}%</strong>{" "}
                        ({ct.responsesWithType}/{ct.totalAnswers})
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-stone-100">
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.max(3, Math.round(ct.share * 100))}%`,
                          backgroundColor: color,
                          opacity: ct.accessible ? 1 : 0.45,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {region.topDomains.length > 0 && (
              <div className="mt-4 border-t border-[var(--line)] pt-3">
                <div className="text-[11px] font-semibold text-[var(--muted)]">
                  최다 인용 도메인 TOP 5 (URL 기준)
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {region.topDomains.slice(0, 5).map((d) => {
                    const label = formatDisplayDomain(d.domain);
                    return (
                      <span
                        key={d.domain}
                        title={label !== d.domain ? d.domain : undefined}
                        className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[11px]"
                      >
                        {label}{" "}
                        <strong className="tabular-nums">{Math.round(d.share * 100)}%</strong>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <div className="text-[11px] font-semibold text-[var(--muted)]">
                개업 첫 30일 실행 우선순위
              </div>
              <ol className="mt-1.5 space-y-1 text-xs leading-relaxed">
                {region.marketingPriorities.map((p, i) => (
                  <li key={i}>
                    {i + 1}. {p}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ))}
      </div>

      {/* Per-AI Source Dependency Heatmap (from /categories/{leaf}/citations) */}
      {citationMatrix.length > 0 && (
        <div className="mt-5 border border-[var(--line)] bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <div>
              <h3 className="text-sm font-bold">
                전국 {regionA.leafNameKo} 업종 · AI별 인용 출처 의존도 매트릭스
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                각 AI가 특정 출처 유형을 얼마나 자주 참조하는지(응답 기준 %) 비교해 공략 채널을
                선택하세요.
              </p>
            </div>
            {citationMatrixWeek && (
              <span className="tabular-nums text-[11px] text-[var(--muted)]">
                기준 주: {citationMatrixWeek}
              </span>
            )}
          </div>

          <p className="mt-2 text-[10px] font-medium text-[var(--muted)] sm:hidden">
            ← 표를 좌우로 스크롤하면 전체 AI 열을 볼 수 있습니다 →
          </p>
          <div className="mt-1.5 overflow-x-auto sm:mt-3">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[11px] text-[var(--muted)]">
                  <th className="py-2 pr-3 text-left font-semibold">출처 유형</th>
                  {modelHeaders.map((h) => (
                    <th key={h.modelId} className="px-1.5 py-2 text-center font-semibold">
                      {h.modelShort}
                    </th>
                  ))}
                  <th className="py-2 pl-2 text-right font-semibold">전체</th>
                  {hasNationalDelta && (
                    <th className="py-2 pl-2 text-right font-semibold whitespace-nowrap">전국 대비</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {citationMatrix.slice(0, 7).map((row) => {
                  const delta = row.deltaVsNationalPct;
                  return (
                    <tr key={row.type}>
                      <td className="py-1.5 pr-3 font-medium whitespace-nowrap">{row.labelKo}</td>
                      {row.cells.map((cell) => (
                        <td key={cell.modelId} className="p-1 text-center">
                          <span
                            className="tabular-nums inline-flex min-w-[44px] items-center justify-center px-1.5 py-1 text-[11px] font-semibold"
                            style={{
                              backgroundColor: heatBg(cell.sharePct),
                              color: heatText(cell.sharePct),
                            }}
                            title={`${cell.responses}/${cell.answers} 응답`}
                          >
                            {cell.sharePct}%
                          </span>
                        </td>
                      ))}
                      <td className="tabular-nums py-1.5 pl-2 text-right font-bold">
                        {row.totalSharePct}%
                      </td>
                      {hasNationalDelta && (
                        <td
                          className={`tabular-nums py-1.5 pl-2 text-right whitespace-nowrap ${
                            typeof delta === "number" && delta >= 8
                              ? "font-bold text-emerald-800"
                              : typeof delta === "number" && delta <= -8
                                ? "font-medium text-stone-500"
                                : "text-[var(--muted)]"
                          }`}
                          title={
                            typeof row.nationalAvgPct === "number"
                              ? `전국 지역 평균 ${row.nationalAvgPct}%`
                              : undefined
                          }
                        >
                          {typeof delta === "number"
                            ? `${delta > 0 ? "+" : ""}${delta}%p`
                            : "-"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {hasNationalDelta && (
            <p className="mt-1.5 text-[10px] text-[var(--muted)]">
              전국 대비: 전체 지역 지수 평균(`/sources?scope=regional`) 대비 해당 업종의 인용률 편차(%p)
            </p>
          )}

          {nationalBenchmarkDomains.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-3">
              <span className="text-[11px] font-semibold text-[var(--muted)]">
                전국 {regionA.leafNameKo} 대표 인용 도메인:
              </span>
              {nationalBenchmarkDomains.slice(0, 6).map((d) => {
                const label = formatDisplayDomain(d.domain);
                return (
                  <span
                    key={d.domain}
                    title={label !== d.domain ? d.domain : undefined}
                    className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[11px]"
                  >
                    {label}{" "}
                    <strong className="tabular-nums text-[var(--muted)]">({d.responses}건)</strong>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

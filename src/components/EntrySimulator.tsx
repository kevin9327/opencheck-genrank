"use client";

import { useMemo, useState } from "react";
import { simulateEntry } from "@/lib/analytics";
import type { RegionAnalysis } from "@/lib/types";

interface EntrySimulatorProps {
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

const RANK_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: "미언급", value: null },
  { label: "10위", value: 10 },
  { label: "5위", value: 5 },
  { label: "3위", value: 3 },
  { label: "2위", value: 2 },
  { label: "1위", value: 1 },
];

export function EntrySimulator({ regionA, regionB }: EntrySimulatorProps) {
  // Align model panel from Region A (same Korean regional panel across both regions)
  const models = regionA.models.length > 0 ? regionA.models : regionB.models;

  const [targets, setTargets] = useState<Record<string, number | null>>(() => {
    const initial: Record<string, number | null> = {};
    models.forEach((m, idx) => {
      // Realistic first-90-day starter scenario: top 3 on highest-weight Naver surface, 5th on #2
      if (idx === 0) initial[m.modelId] = 3;
      else if (idx === 1) initial[m.modelId] = 5;
      else initial[m.modelId] = null;
    });
    return initial;
  });

  const simA = useMemo(() => simulateEntry(regionA, targets), [regionA, targets]);
  const simB = useMemo(() => simulateEntry(regionB, targets), [regionB, targets]);

  const applyPreset = (mode: "naver" | "global" | "balanced") => {
    const next: Record<string, number | null> = {};
    models.forEach((m) => {
      const id = m.modelId.toLowerCase();
      const name = m.name.toLowerCase();
      const isNaver = id.includes("naver") || name.includes("네이버");
      if (mode === "naver") {
        next[m.modelId] = isNaver ? 2 : null;
      } else if (mode === "global") {
        next[m.modelId] = isNaver ? null : 2;
      } else {
        next[m.modelId] = 3;
      }
    });
    setTargets(next);
  };

  return (
    <section className="print-break-avoid border-t border-[var(--line)] pt-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
            Entry Simulator · Methodology v{regionA.methodologyVersion}
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">
            개업 90일 AI 추천 진입 시뮬레이터
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            내 가게가 각 AI에서 목표 순위를 달성했을 때, 두 후보 상권의 실제 기존 가게들과 비교해
            몇 위로 진입하는지 GenRank 공식{" "}
            <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">
              S = [1 / (1 + log10(r))] × 가중치
            </code>
            로 즉시 계산합니다.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyPreset("naver")}
            className="min-h-[38px] border border-[var(--line-strong)] bg-white px-3 text-xs font-medium hover:bg-stone-100"
          >
            네이버 집중 공략
          </button>
          <button
            type="button"
            onClick={() => applyPreset("global")}
            className="min-h-[38px] border border-[var(--line-strong)] bg-white px-3 text-xs font-medium hover:bg-stone-100"
          >
            ChatGPT·Claude 공략
          </button>
          <button
            type="button"
            onClick={() => applyPreset("balanced")}
            className="min-h-[38px] border border-[var(--line-strong)] bg-white px-3 text-xs font-medium hover:bg-stone-100"
          >
            전 AI 3위 균형
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="border border-[var(--line)] bg-white p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between border-b border-[var(--line)] pb-2 text-xs font-semibold text-[var(--muted)]">
            <span>AI 서비스 (지역 패널 가중치)</span>
            <span>목표 노출 순위 선택</span>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {models.map((m) => {
              const currentVal = targets[m.modelId] ?? null;
              return (
                <div
                  key={m.modelId}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold">{m.name}</div>
                    <div className="tabular-nums text-xs text-[var(--muted)]">
                      지역 가중치 {m.weightPct}% ·{" "}
                      {m.collection === "serp" || m.modelId.toLowerCase().startsWith("serpapi/")
                        ? "검색 화면(SERP)"
                        : "AI 앱(API)"}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {RANK_OPTIONS.map((opt) => {
                      const active = currentVal === opt.value;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            setTargets((prev) => ({
                              ...prev,
                              [m.modelId]: opt.value,
                            }))
                          }
                          className={`min-h-[36px] min-w-[44px] border px-2 text-xs font-medium transition-colors ${
                            active
                              ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                              : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Side-by-side Simulation Results */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {[
            {
              tag: "후보 A",
              region: regionA,
              sim: simA,
              accent: "border-l-4 border-l-[var(--region-a)]",
              textColor: "text-[var(--region-a)]",
            },
            {
              tag: "후보 B",
              region: regionB,
              sim: simB,
              accent: "border-l-4 border-l-[var(--region-b)]",
              textColor: "text-[var(--region-b)]",
            },
          ].map(({ tag, region, sim, accent, textColor }) => (
            <div
              key={region.regionId}
              className={`border border-[var(--line)] bg-white p-5 ${accent}`}
            >
              <div className="flex items-baseline justify-between">
                <div>
                  <span className={`text-xs font-bold ${textColor}`}>{tag}</span>
                  <h3 className="text-base font-bold">{region.regionNameKo}</h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[var(--muted)]">예상 진입 순위</div>
                  <div className="tabular-nums text-2xl font-extrabold">
                    {sim.simulatedScore > 0 ? `${sim.predictedRank}위` : "순위권 외"}
                    <span className="ml-1 text-xs font-normal text-[var(--muted)]">
                      / {sim.totalRanked}곳
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--line)] pt-3 text-center">
                <div>
                  <div className="text-[11px] text-[var(--muted)]">예상 점수</div>
                  <div className="tabular-nums text-sm font-bold">
                    {sim.simulatedScore.toFixed(1)}점
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--muted)]">1위까지 격차</div>
                  <div className="tabular-nums text-sm font-bold">
                    {sim.gapToTop1 === 0 ? "1위 달성" : `-${sim.gapToTop1.toFixed(1)}점`}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--muted)]">TOP 3 격차</div>
                  <div className="tabular-nums text-sm font-bold">
                    {sim.gapToTop3 === 0 ? "TOP 3 진입" : `-${sim.gapToTop3.toFixed(1)}점`}
                  </div>
                </div>
              </div>

              {sim.beatsEntities.length > 0 && (
                <p className="mt-3 text-xs text-[var(--muted)]">
                  추월 예상 기존 가게:{" "}
                  <span className="font-medium text-[var(--ink)]">
                    {sim.beatsEntities.slice(0, 3).join(", ")}
                    {sim.beatsEntities.length > 3
                      ? ` 외 ${sim.beatsEntities.length - 3}곳`
                      : ""}
                  </span>
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

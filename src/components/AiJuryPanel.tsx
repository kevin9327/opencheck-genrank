"use client";

import { useState } from "react";
import type { RegionAnalysis } from "@/lib/types";

interface AiJuryPanelProps {
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

export function AiJuryPanel({ regionA, regionB }: AiJuryPanelProps) {
  const models = regionA.models.length > 0 ? regionA.models : regionB.models;
  const [selectedModelId, setSelectedModelId] = useState<string>(
    models[0]?.modelId ?? ""
  );
  const [expanded, setExpanded] = useState(false);

  const activeId =
    models.some((m) => m.modelId === selectedModelId)
      ? selectedModelId
      : models[0]?.modelId ?? "";

  const modelA = regionA.models.find((m) => m.modelId === activeId);
  const modelB = regionB.models.find((m) => m.modelId === activeId);

  return (
    <section className="print-break-avoid border-t border-[var(--line)] pt-8">
      <div>
        <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
          6-AI Jury Evidence · Verbatim Answers
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">
          6개 AI 배심원 실제 답변 원문 대조
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          각 AI가 두 후보 상권의 어떤 가게를 어떤 이유로 1~3위에 올렸는지 실제 응답 원문과 인용
          출처를 나란히 대조합니다.
        </p>
      </div>

      {/* Model selector tabs */}
      <div
        role="tablist"
        aria-label="AI 서비스 선택"
        className="mt-4 flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-3"
      >
        {models.map((m) => {
          const isSelected = m.modelId === activeId;
          return (
            <button
              key={m.modelId}
              role="tab"
              aria-selected={isSelected}
              type="button"
              onClick={() => {
                setSelectedModelId(m.modelId);
                setExpanded(false);
              }}
              className={`min-h-[40px] border px-3 text-left text-xs font-semibold transition-colors ${
                isSelected
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-white text-[var(--ink)] hover:border-[var(--ink)]"
              }`}
            >
              <span>{m.name}</span>
              <span
                className={`ml-1.5 tabular-nums font-normal ${
                  isSelected ? "text-stone-300" : "text-[var(--muted)]"
                }`}
              >
                {m.weightPct}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Side-by-side raw evidence */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          {
            tag: "후보 A",
            region: regionA,
            model: modelA,
            tagClass: "text-[var(--region-a)]",
            borderClass: "border-t-2 border-t-[var(--region-a)]",
          },
          {
            tag: "후보 B",
            region: regionB,
            model: modelB,
            tagClass: "text-[var(--region-b)]",
            borderClass: "border-t-2 border-t-[var(--region-b)]",
          },
        ].map(({ tag, region, model, tagClass, borderClass }) => (
          <div
            key={region.regionId}
            className={`border border-[var(--line)] bg-white p-4 ${borderClass}`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span className={`text-xs font-bold ${tagClass}`}>{tag}</span>
                <h3 className="text-base font-bold">{region.regionNameKo}</h3>
              </div>
              <span className="tabular-nums text-xs text-[var(--muted)]">
                인용 출처 {model?.citationCount ?? 0}건
              </span>
            </div>

            {!model || model.status !== "ok" ? (
              <p className="mt-3 text-sm text-[var(--muted)]">
                이번 측정 주에 해당 AI 응답이 비어 있거나 수집되지 않았습니다 (상태:{" "}
                {model?.status ?? "없음"}).
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {model.topEntities.length === 0 ? (
                    <span className="text-xs text-[var(--muted)]">
                      추출된 추천 가게 없음
                    </span>
                  ) : (
                    model.topEntities.slice(0, 5).map((e) => (
                      <span
                        key={`${e.id}-${e.rank}`}
                        className="border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-xs"
                      >
                        <strong className="tabular-nums mr-1">{e.rank}위</strong>
                        {e.name}
                      </span>
                    ))
                  )}
                </div>

                <div className="mt-3 border-t border-[var(--line)] pt-3">
                  <p className="whitespace-pre-line text-sm leading-relaxed text-stone-800">
                    {expanded ? model.responseText : model.responseExcerpt}
                  </p>
                  {model.responseText.length > model.responseExcerpt.length && (
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      className="no-print mt-2 text-xs font-semibold underline underline-offset-4 hover:text-stone-600"
                    >
                      {expanded ? "요약으로 접기" : "AI 답변 원문 전체 보기"}
                    </button>
                  )}
                </div>

                {model.citations.length > 0 && (
                  <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                    <div className="text-[11px] font-semibold text-[var(--muted)]">
                      실제 인용 링크 ({model.citations.length}건)
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {model.citations.slice(0, 4).map((c, idx) => (
                        <li key={`${c.url}-${idx}`} className="truncate text-xs">
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-stone-700 underline decoration-stone-300 underline-offset-2 hover:text-[var(--ink)]"
                          >
                            [{c.domain}] {c.title || c.url}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

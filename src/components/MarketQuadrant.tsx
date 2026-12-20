"use client";

import type { RegionAnalysis } from "@/lib/types";

interface MarketQuadrantProps {
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

function getDemandPlotValue(r: RegionAnalysis): number | null {
  // Strict 0..100 rankScore ONLY (no mixed-scale fallback with raw search volume)
  return r.demand?.rankScore ?? null;
}

export function MarketQuadrant({ regionA, regionB }: MarketQuadrantProps) {
  const demA = getDemandPlotValue(regionA);
  const demB = getDemandPlotValue(regionB);
  if (demA === null && demB === null) return null;

  const width = 460;
  const height = 216;
  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xFor = (demand: number) =>
    padL + (Math.max(0, Math.min(100, demand)) / 100) * plotW;
  // Lower entrenchment is higher up (easier entry near top)
  const yFor = (entrenchment: number) =>
    padT + (Math.max(0, Math.min(100, entrenchment)) / 100) * plotH;

  const midX = xFor(40);
  const midY = yFor(50);

  const pts = [
    { key: "A", region: regionA, demand: demA, color: "#1d4ed8" },
    { key: "B", region: regionB, demand: demB, color: "#c2410c" },
  ]
    .filter(
      (p): p is { key: string; region: RegionAnalysis; demand: number; color: string } =>
        p.demand !== null
    )
    .map((p) => ({
      ...p,
      cx: xFor(p.demand),
      cy: yFor(p.region.entrenchmentScore),
      labelDy: 3.5,
    }));

  // Avoid A/B label collision when two districts sit close together
  if (pts.length === 2) {
    const [p1, p2] = pts;
    if (Math.abs(p1.cx - p2.cx) < 105 && Math.abs(p1.cy - p2.cy) < 18) {
      if (p1.cy <= p2.cy) {
        p1.labelDy = -11;
        p2.labelDy = 15;
      } else {
        p2.labelDy = -11;
        p1.labelDy = 15;
      }
    }
  }

  return (
    <section className="print-break-avoid border border-[var(--line)] bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
            Demand × Entrenchment Matrix
          </p>
          <h2 className="mt-0.5 text-lg font-bold tracking-tight">
            2축 포지셔닝: 검색 수요 vs 기존 강자 고착도
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            AI 추천이 분산되어 있어도 검색 수요가 높으면 <strong>격전지</strong>, 수요는 적고
            고착도가 낮으면 <strong>니치 진입지</strong>입니다. 우측 상단이 가장 활발한 경쟁
            구간입니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="border border-[var(--region-a)] bg-[var(--region-a-soft)] px-2 py-0.5 font-semibold text-[var(--region-a)]">
            A · {regionA.marketQuadrant}
          </span>
          <span className="border border-[var(--region-b)] bg-[var(--region-b-soft)] px-2 py-0.5 font-semibold text-[var(--region-b)]">
            B · {regionB.marketQuadrant}
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto h-auto w-full max-w-2xl"
          role="img"
          aria-label="검색 수요와 기존 강자 고착도 2축 포지셔닝 사분면"
        >
          {/* Soft quadrant background fills */}
          <rect x={padL} y={padT} width={midX - padL} height={midY - padT} fill="#faf9f6" />
          <rect x={midX} y={padT} width={width - padR - midX} height={midY - padT} fill="#f0fdf4" />
          <rect x={padL} y={midY} width={midX - padL} height={height - padB - midY} fill="#f5f5f4" />
          <rect x={midX} y={midY} width={width - padR - midX} height={height - padB - midY} fill="#fffbeb" />

          {/* Border & crosshair */}
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="#d6d3d1"
          />
          <line x1={midX} x2={midX} y1={padT} y2={height - padB} stroke="#a8a29e" strokeDasharray="3 3" />
          <line x1={padL} x2={width - padR} y1={midY} y2={midY} stroke="#a8a29e" strokeDasharray="3 3" />

          {/* Quadrant corner labels — 100% aligned with classifyMarketQuadrant (40, 50) */}
          <text x={padL + 6} y={padT + 13} fontSize="9.5" fill="#57534e" fontWeight="600">
            저수요·저고착 니치
          </text>
          <text x={width - padR - 6} y={padT + 13} textAnchor="end" fontSize="9.5" fill="#166534" fontWeight="700">
            고수요·고분산 격전지
          </text>
          <text x={padL + 6} y={height - padB - 6} fontSize="9.5" fill="#57534e" fontWeight="600">
            저수요·고착 주의
          </text>
          <text x={width - padR - 6} y={height - padB - 6} textAnchor="end" fontSize="9.5" fill="#92400e" fontWeight="600">
            고수요·고착 격전지
          </text>

          {/* Axis captions */}
          <text x={padL + plotW / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="#57534e">
            검색 수요 지수 (낮음 → 높음 · GenRank rankScore 0~100)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="10"
            fill="#57534e"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
          >
            강자 고착도 (위=덜 굳음 · 아래=굳음)
          </text>

          {/* Region markers */}
          {pts.map((p) => {
            const alignRight = p.cx > width - padR - 90;
            const textX = p.labelDy !== 3.5 ? p.cx : alignRight ? p.cx - 11 : p.cx + 11;
            const anchor = p.labelDy !== 3.5 ? "middle" : alignRight ? "end" : "start";
            return (
              <g key={p.key}>
                <circle
                  cx={p.cx}
                  cy={p.cy}
                  r="7.5"
                  fill={p.color}
                  fillOpacity="0.92"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <text
                  x={p.cx}
                  y={p.cy + 3.2}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="800"
                  fill="#ffffff"
                >
                  {p.key}
                </text>
                <text
                  x={textX}
                  y={Math.max(padT + 10, Math.min(height - padB - 4, p.cy + p.labelDy))}
                  textAnchor={anchor}
                  fontSize="10"
                  fontWeight="700"
                  fill={p.color}
                >
                  {p.region.regionNameKo} ({Math.round(p.demand)}, {p.region.entrenchmentScore})
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

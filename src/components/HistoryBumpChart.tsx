"use client";

import type { RegionAnalysis } from "@/lib/types";

interface HistoryBumpChartProps {
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

const LINE_COLORS = ["#141413", "#1d4ed8", "#c2410c", "#047857", "#78716c"];

function RegionBumpSvg({
  region,
  tag,
  accentColor,
}: {
  region: RegionAnalysis;
  tag: string;
  accentColor: string;
}) {
  const hist = region.history;
  if (!hist || hist.weeks.length < 2 || hist.series.length === 0) {
    return (
      <div className="border border-[var(--line)] bg-white p-4">
        <span className="text-xs font-bold" style={{ color: accentColor }}>
          {tag}
        </span>
        <h3 className="text-base font-bold">{region.regionNameKo} 순위 변동 이력</h3>
        <p className="mt-4 text-xs text-[var(--muted)]">
          다주간 이력 데이터가 아직 충분하지 않습니다.
        </p>
      </div>
    );
  }

  const width = 460;
  const height = 210;
  const padLeft = 28;
  const padRight = 108;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const maxRank = 8;

  const xFor = (idx: number) =>
    hist.weeks.length > 1
      ? padLeft + (idx / (hist.weeks.length - 1)) * plotW
      : padLeft + plotW / 2;

  const yFor = (rank: number) => {
    const clamped = Math.max(1, Math.min(maxRank, rank));
    return padTop + ((clamped - 1) / (maxRank - 1)) * plotH;
  };

  const formatShortWeek = (w: string) => w.slice(5).replace("-", "/");

  return (
    <div className="border border-[var(--line)] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-2">
        <div>
          <span className="text-xs font-bold" style={{ color: accentColor }}>
            {tag}
          </span>
          <h3 className="text-base font-bold">
            {region.regionNameKo} {hist.weeks.length}주 자리 바뀜 추이
          </h3>
        </div>
        <div className="tabular-nums text-[11px] text-[var(--muted)]">
          1위 연속{" "}
          <strong className="text-[var(--ink)]">{hist.top1StreakWeeks}주</strong> · 교체율{" "}
          <strong className="text-[var(--ink)]">{hist.top5TurnoverPct}%</strong>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[300px]"
          role="img"
          aria-label={`${region.regionNameKo} 최근 ${hist.weeks.length}주 상위 5곳 순위 추이`}
        >
          {/* Horizontal rank guides */}
          {[1, 3, 5, 8].map((r) => (
            <g key={r}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={yFor(r)}
                y2={yFor(r)}
                stroke="#ece9e1"
                strokeDasharray={r === 1 ? undefined : "2 3"}
              />
              <text
                x={padLeft - 6}
                y={yFor(r) + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#78716c"
              >
                {r === 8 ? "8+" : `${r}`}
              </text>
            </g>
          ))}

          {/* X-axis week ticks */}
          {hist.weeks.map((w, idx) => {
            const showTick =
              idx === 0 || idx === hist.weeks.length - 1 || idx === Math.floor(hist.weeks.length / 2);
            if (!showTick) return null;
            return (
              <text
                key={w}
                x={xFor(idx)}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#78716c"
              >
                {formatShortWeek(w)}
              </text>
            );
          })}

          {/* Compute collision-free right-hand label Y positions */}
          {(() => {
            const rawLabels = hist.series
              .map((s, sIdx) => {
                const lastPt = s.weeks[s.weeks.length - 1];
                const rawY = lastPt?.rank !== null ? yFor(lastPt.rank) : null;
                return rawY !== null ? { entityId: s.entityId, sIdx, s, rawY, y: rawY } : null;
              })
              .filter((x): x is NonNullable<typeof x> => x !== null)
              .sort((a, b) => a.rawY - b.rawY);

            const minGap = 13;
            const maxLabelY = height - 12;
            // Push down when overlapping
            for (let i = 1; i < rawLabels.length; i++) {
              if (rawLabels[i].y - rawLabels[i - 1].y < minGap) {
                rawLabels[i].y = rawLabels[i - 1].y + minGap;
              }
            }
            // Clamp from bottom up so trailing labels never stack at the floor
            if (rawLabels.length > 0 && rawLabels[rawLabels.length - 1].y > maxLabelY) {
              rawLabels[rawLabels.length - 1].y = maxLabelY;
              for (let i = rawLabels.length - 2; i >= 0; i--) {
                if (rawLabels[i + 1].y - rawLabels[i].y < minGap) {
                  rawLabels[i].y = Math.max(padTop, rawLabels[i + 1].y - minGap);
                }
              }
            }
            const labelYMap = new Map(rawLabels.map((l) => [l.entityId, l.y]));

            return hist.series.map((s, sIdx) => {
              const color = LINE_COLORS[sIdx % LINE_COLORS.length];
              const segments: string[] = [];
              let inSeg = false;
              s.weeks.forEach((pt, i) => {
                if (pt.rank === null) {
                  inSeg = false;
                  return;
                }
                const x = xFor(i).toFixed(1);
                const y = yFor(pt.rank).toFixed(1);
                segments.push(`${inSeg ? "L" : "M"}${x},${y}`);
                inSeg = true;
              });

              const lastLabelY = labelYMap.get(s.entityId) ?? null;
              const shortName = s.name.length > 8 ? `${s.name.slice(0, 7)}…` : s.name;

              return (
                <g key={s.entityId}>
                  {segments.length > 0 && (
                    <path
                      d={segments.join(" ")}
                      fill="none"
                      stroke={color}
                      strokeWidth={sIdx === 0 ? 2.4 : 1.5}
                      strokeOpacity={sIdx === 0 ? 1 : 0.78}
                    />
                  )}
                  {s.weeks.map((pt, i) =>
                    pt.rank !== null ? (
                      <circle
                        key={pt.weekStart}
                        cx={xFor(i)}
                        cy={yFor(pt.rank)}
                        r={i === s.weeks.length - 1 ? 3.5 : 2.2}
                        fill={color}
                      />
                    ) : null
                  )}
                  {lastLabelY !== null && (
                    <text
                      x={width - padRight + 8}
                      y={Math.min(height - 10, lastLabelY) + 3.5}
                      fontSize="10"
                      fontWeight={sIdx === 0 ? "700" : "500"}
                      fill={color}
                    >
                      {shortName}
                      {s.isNewEntrant ? " ★" : ""}
                    </text>
                  )}
                </g>
              );
            });
          })()}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-[var(--muted)]">
        역대 1위 교체{" "}
        <strong className="text-[var(--ink)]">{hist.uniqueLeadersCount}곳</strong> · 후반부 상위 5곳
        신규 진입{" "}
        <strong className="text-[var(--ink)]">{hist.newEntrantsTop5Count}곳</strong>
        {hist.newEntrantsTop5Count > 0 ? " (★ 표시)" : ""}
      </p>
    </div>
  );
}

export function HistoryBumpChart({ regionA, regionB }: HistoryBumpChartProps) {
  if (!regionA.history && !regionB.history) return null;

  return (
    <section className="print-break-avoid border-t border-[var(--line)] pt-8">
      <div>
        <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
          Multi-Week Entrenchment · History
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">
          터줏대감 고착도 · 최근 주간 순위 변동 추이
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          한 주짜리 반짝 순위가 아니라 실제 몇 주 동안 1위가 고정되어 있는지, 새 가게가 상위 5곳에
          들어온 기록이 있는지 확인합니다.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RegionBumpSvg region={regionA} tag="후보 A" accentColor="var(--region-a)" />
        <RegionBumpSvg region={regionB} tag="후보 B" accentColor="var(--region-b)" />
      </div>
    </section>
  );
}

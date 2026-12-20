"use client";

interface MetricCompareBarProps {
  label: string;
  hint: string;
  valueA: number;
  valueB: number;
  displayA?: string;
  displayB?: string;
  maxScale?: number;
  nameA: string;
  nameB: string;
  unit?: string;
  lowerIsBetter?: boolean;
}

export function MetricCompareBar({
  label,
  hint,
  valueA,
  valueB,
  displayA,
  displayB,
  maxScale = 100,
  nameA,
  nameB,
  unit = "점",
  lowerIsBetter = false,
}: MetricCompareBarProps) {
  const aWins = lowerIsBetter ? valueA < valueB : valueA > valueB;
  const bWins = lowerIsBetter ? valueB < valueA : valueB > valueA;

  const pctA = maxScale > 0 ? Math.max(2, Math.min(100, (valueA / maxScale) * 100)) : 2;
  const pctB = maxScale > 0 ? Math.max(2, Math.min(100, (valueB / maxScale) * 100)) : 2;

  return (
    <div className="border border-[var(--line)] bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">{label}</h3>
        <span className="shrink-0 text-[11px] text-[var(--muted)]">
          {lowerIsBetter ? "낮을수록 유리" : "높을수록 유리"}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{hint}</p>

      <div className="mt-4 space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--region-a)]">
              A · {nameA} {aWins ? "✓ 유리" : ""}
            </span>
            <span className="tabular-nums font-bold">
              {displayA ?? `${valueA}${unit}`}
            </span>
          </div>
          <div className="mt-1 h-2 w-full bg-stone-100">
            <div
              className="h-full bg-[var(--region-a)] transition-all"
              style={{
                width: `${pctA}%`,
                opacity: lowerIsBetter && !aWins && bWins ? 0.45 : 1,
              }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--region-b)]">
              B · {nameB} {bWins ? "✓ 유리" : ""}
            </span>
            <span className="tabular-nums font-bold">
              {displayB ?? `${valueB}${unit}`}
            </span>
          </div>
          <div className="mt-1 h-2 w-full bg-stone-100">
            <div
              className="h-full bg-[var(--region-b)] transition-all"
              style={{
                width: `${pctB}%`,
                opacity: lowerIsBetter && !bWins && aWins ? 0.45 : 1,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

import { NextResponse } from "next/server";
import {
  fetchCategoriesKo,
  fetchMethodologyKo,
  fetchRegionalRunsKo,
  fetchRegionsKo,
  GenRankError,
  mergeTelemetry,
} from "@/lib/genrank-client";
import type { CategoryItem, MethodologyInfo, RegionItem } from "@/lib/types";

export const dynamic = "force-dynamic";

interface RegionalCategoryOption {
  key: string;
  nameKo: string;
  nameEn: string;
  regionCount: number;
  regionIds: string[];
}

interface PresetPair {
  label: string;
  leafKey: string;
  regionAId: string;
  regionBId: string;
}

const PREFERRED_LEAF_HINTS = ["cafe", "dental", "dermatology", "dining", "hair", "pilates", "oriental"];
const PREFERRED_REGION_HINTS = ["gangnam", "mapo", "seongsu", "songpa", "bundang", "haeundae", "suwon", "yongsan"];

function pickPresets(
  categories: RegionalCategoryOption[],
  regionMap: Map<string, RegionItem>
): PresetPair[] {
  const candidates = [...categories]
    .filter((c) => c.regionIds.length >= 2)
    .sort((a, b) => {
      const aHint = PREFERRED_LEAF_HINTS.some((h) => a.key.toLowerCase().includes(h)) ? 1 : 0;
      const bHint = PREFERRED_LEAF_HINTS.some((h) => b.key.toLowerCase().includes(h)) ? 1 : 0;
      if (bHint !== aHint) return bHint - aHint;
      return b.regionCount - a.regionCount;
    });

  const presets: PresetPair[] = [];
  for (const cat of candidates) {
    if (presets.length >= 3) break;
    const sortedRegions = cat.regionIds
      .map((id) => regionMap.get(id))
      .filter((r): r is RegionItem => Boolean(r))
      .sort((a, b) => {
        const aPref = PREFERRED_REGION_HINTS.findIndex((h) => a.slug.toLowerCase().includes(h));
        const bPref = PREFERRED_REGION_HINTS.findIndex((h) => b.slug.toLowerCase().includes(h));
        const aScore = aPref === -1 ? 99 : aPref;
        const bScore = bPref === -1 ? 99 : bPref;
        if (aScore !== bScore) return aScore - bScore;
        return b.leaves.length - a.leaves.length;
      });

    if (sortedRegions.length >= 2) {
      const regA = sortedRegions[0];
      const regB = sortedRegions[1];
      presets.push({
        label: `${cat.nameKo} · ${regA.name_ko} vs ${regB.name_ko}`,
        leafKey: cat.key,
        regionAId: regA.id,
        regionBId: regB.id,
      });
    }
  }
  return presets;
}

export async function GET() {
  try {
    const [regionsEnv, categoriesEnv, runsEnv, methodologyEnv] = await Promise.all([
      fetchRegionsKo(),
      fetchCategoriesKo(),
      fetchRegionalRunsKo().catch(() => null),
      fetchMethodologyKo().catch(() => null),
    ]);

    const catByKey = new Map<string, CategoryItem>();
    for (const c of categoriesEnv.data.categories ?? []) {
      catByKey.set(c.key, c);
    }

    const regionMap = new Map<string, RegionItem>();
    const leafRegions = new Map<string, Set<string>>();

    for (const reg of regionsEnv.data.regions ?? []) {
      const measuredLeaves = (reg.leaves ?? []).filter((l) => l.weeks_measured > 0);
      if (measuredLeaves.length === 0) continue;
      regionMap.set(reg.id, reg);
      for (const leaf of measuredLeaves) {
        const set = leafRegions.get(leaf.key) ?? new Set<string>();
        set.add(reg.id);
        leafRegions.set(leaf.key, set);
      }
    }

    const regionalCategories: RegionalCategoryOption[] = Array.from(leafRegions.entries())
      .map(([key, ids]) => {
        const cat = catByKey.get(key);
        return {
          key,
          nameKo: cat?.name_ko ?? key,
          nameEn: cat?.name_en ?? key,
          regionCount: ids.size,
          regionIds: Array.from(ids),
        };
      })
      .filter((c) => c.regionCount >= 2)
      .sort((a, b) => b.regionCount - a.regionCount || a.nameKo.localeCompare(b.nameKo, "ko"));

    const regions = Array.from(regionMap.values())
      .map((r) => ({
        id: r.id,
        slug: r.slug,
        nameKo: r.name_ko,
        nameEn: r.name_en,
        level: r.level,
        parentId: r.parent_id ?? null,
        leafCount: r.leaves.length,
      }))
      .sort((a, b) => a.nameKo.localeCompare(b.nameKo, "ko"));

    const completedRun = runsEnv?.data.runs?.find((r) => r.status === "completed");
    const latestRun = runsEnv?.data.runs?.[0];

    const methodology: MethodologyInfo = {
      currentVersion: methodologyEnv?.data.current?.version ?? null,
      effectiveFrom: methodologyEnv?.data.current?.effective_from ?? null,
      nextVersion: methodologyEnv?.data.next?.version ?? null,
      nextEffectiveFrom: methodologyEnv?.data.next?.effective_from ?? null,
    };

    const telemetry = mergeTelemetry([
      regionsEnv.telemetry,
      categoriesEnv.telemetry,
      runsEnv?.telemetry,
      methodologyEnv?.telemetry,
    ]);

    return NextResponse.json(
      {
        latestCompletedWeek: completedRun?.week_start ?? latestRun?.week_start ?? null,
        runStatus: latestRun?.status ?? null,
        questionsCompleted: completedRun?.questions_completed ?? null,
        questionsTotal: completedRun?.questions_total ?? null,
        methodology,
        totalRegions: regions.length,
        totalCategories: regionalCategories.length,
        categories: regionalCategories,
        regions,
        presets: pickPresets(regionalCategories, regionMap),
        telemetry,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch (err) {
    if (err instanceof GenRankError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          retryAfterSec: err.retryAfterSec,
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        error: "지역·업종 목록을 불러오는 중 예상치 못한 오류가 발생했습니다.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}

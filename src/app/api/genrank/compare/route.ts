import { NextRequest, NextResponse } from "next/server";
import { analyzeRegion, compareRegions } from "@/lib/analytics";
import {
  fetchCategoriesKo,
  fetchCategoryCitationsKo,
  fetchRegionalQuestionResults,
  fetchRegionsKo,
  GenRankError,
} from "@/lib/genrank-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const leafKey = searchParams.get("leaf")?.trim();
  const regionAId = searchParams.get("a")?.trim();
  const regionBId = searchParams.get("b")?.trim();

  if (!leafKey || !regionAId || !regionBId) {
    return NextResponse.json(
      {
        error: "비교할 업종(leaf)과 후보 상권 A(a), 후보 상권 B(b)를 모두 선택해 주세요.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  if (regionAId === regionBId) {
    return NextResponse.json(
      {
        error: "서로 다른 두 후보 상권을 선택해야 비교 판정이 가능합니다.",
        code: "SAME_REGION",
      },
      { status: 400 }
    );
  }

  try {
    const [regionsEnv, categoriesEnv] = await Promise.all([
      fetchRegionsKo(),
      fetchCategoriesKo(),
    ]);

    const regA = regionsEnv.data.regions.find((r) => r.id === regionAId || r.slug === regionAId);
    const regB = regionsEnv.data.regions.find((r) => r.id === regionBId || r.slug === regionBId);

    if (!regA || !regB) {
      return NextResponse.json(
        {
          error: "선택한 지역을 GenRank 지역 지수에서 찾을 수 없습니다.",
          code: "UNKNOWN_REGION",
        },
        { status: 400 }
      );
    }

    const hasA = regA.leaves.some((l) => l.key === leafKey);
    const hasB = regB.leaves.some((l) => l.key === leafKey);
    if (!hasA || !hasB) {
      const missingName = !hasA ? regA.name_ko : regB.name_ko;
      return NextResponse.json(
        {
          error: `${missingName}에는 해당 업종(${leafKey})의 측정 데이터가 아직 없습니다. 다른 상권을 선택해 주세요.`,
          code: "UNMEASURED_PAIR",
        },
        { status: 404 }
      );
    }

    const catInfo = categoriesEnv.data.categories.find((c) => c.key === leafKey);
    const leafNameKo = catInfo?.name_ko ?? leafKey;

    const [resA, resB, nationalCitations] = await Promise.all([
      fetchRegionalQuestionResults(leafKey, regA.slug, regA.id),
      fetchRegionalQuestionResults(leafKey, regB.slug, regB.id),
      fetchCategoryCitationsKo(leafKey).catch(() => null),
    ]);

    const analysisA = analyzeRegion(resA.data, {
      regionId: regA.id,
      regionSlug: regA.slug,
      regionNameKo: regA.name_ko,
      leafKey,
      leafNameKo,
    });

    const analysisB = analyzeRegion(resB.data, {
      regionId: regB.id,
      regionSlug: regB.slug,
      regionNameKo: regB.name_ko,
      leafKey,
      leafNameKo,
    });

    const verdict = compareRegions(analysisA, analysisB);

    return NextResponse.json(
      {
        verdict,
        nationalBenchmarkDomains: nationalCitations?.data.domains?.slice(0, 6) ?? [],
        telemetry: {
          ...resB.telemetry,
          cacheHit: resA.telemetry.cacheHit && resB.telemetry.cacheHit,
          staleAt: resA.telemetry.staleAt ?? resB.telemetry.staleAt,
        },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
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
        error: "상권 비교 데이터를 분석하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}

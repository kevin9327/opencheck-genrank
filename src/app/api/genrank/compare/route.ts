import { NextRequest, NextResponse } from "next/server";
import {
  analyzeRegion,
  buildCitationMatrix,
  compareRegions,
  computeRegionalSourceAverages,
  isSelfCitationDomain,
} from "@/lib/analytics";
import {
  fetchCategoriesKo,
  fetchCategoryCitationsKo,
  fetchCategoryQuestionMeta,
  fetchQuestionHistory,
  fetchRegionalQuestionResults,
  fetchRegionalSourcesKo,
  fetchRegionsKo,
  GenRankError,
  mergeTelemetry,
} from "@/lib/genrank-client";
import { detectPlaybookDomain } from "@/lib/playbooks";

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
    const playbookDomain = detectPlaybookDomain(leafKey, leafNameKo);

    // Core results are required; history, citations matrix, and demand signals enrich gracefully
    const [resA, resB] = await Promise.all([
      fetchRegionalQuestionResults(leafKey, regA.slug, regA.id),
      fetchRegionalQuestionResults(leafKey, regB.slug, regB.id),
    ]);

    const partialWarnings: string[] = [];
    const [histA, histB, categoryCitations, qMetaA, qMetaB, regionalSources] = await Promise.all([
      fetchQuestionHistory(leafKey, regA.slug, regA.id, 12).catch(() => {
        partialWarnings.push(`${regA.name_ko} 다주간 이력 조회를 일시적으로 건너뛰었습니다.`);
        return null;
      }),
      fetchQuestionHistory(leafKey, regB.slug, regB.id, 12).catch(() => {
        partialWarnings.push(`${regB.name_ko} 다주간 이력 조회를 일시적으로 건너뛰었습니다.`);
        return null;
      }),
      fetchCategoryCitationsKo(leafKey).catch(() => {
        partialWarnings.push("전국 업종 AI별 출처 매트릭스 조회를 일시적으로 건너뛰었습니다.");
        return null;
      }),
      fetchCategoryQuestionMeta(leafKey, regA.id).catch(() => {
        partialWarnings.push(`${regA.name_ko} 검색 수요 지표 조회를 일시적으로 건너뛰었습니다.`);
        return null;
      }),
      fetchCategoryQuestionMeta(leafKey, regB.id).catch(() => {
        partialWarnings.push(`${regB.name_ko} 검색 수요 지표 조회를 일시적으로 건너뛰었습니다.`);
        return null;
      }),
      fetchRegionalSourcesKo().catch(() => {
        partialWarnings.push("전국 지역 평균 출처 벤치마크 조회를 일시적으로 건너뛰었습니다.");
        return null;
      }),
    ]);

    const slugA = `${leafKey}--${regA.slug}`;
    const slugB = `${leafKey}--${regB.slug}`;
    // Strict exact slug match ONLY — never risk attaching a sibling question's signals
    const matchedMetaA = qMetaA?.data.questions?.find((q) => q.slug === slugA) ?? null;
    const matchedMetaB = qMetaB?.data.questions?.find((q) => q.slug === slugB) ?? null;

    // Apples-to-apples scoring: disable history term on BOTH sides if either region lacks it
    const bothHaveHistory = Boolean(histA?.data?.points?.length && histB?.data?.points?.length);

    const analysisA = analyzeRegion(
      resA.data,
      {
        regionId: regA.id,
        regionSlug: regA.slug,
        regionNameKo: regA.name_ko,
        leafKey,
        leafNameKo,
      },
      {
        history: histA?.data ?? null,
        questionMeta: matchedMetaA,
        disableHistoryInScore: !bothHaveHistory,
      }
    );

    const analysisB = analyzeRegion(
      resB.data,
      {
        regionId: regB.id,
        regionSlug: regB.slug,
        regionNameKo: regB.name_ko,
        leafKey,
        leafNameKo,
      },
      {
        history: histB?.data ?? null,
        questionMeta: matchedMetaB,
        disableHistoryInScore: !bothHaveHistory,
      }
    );

    const verdict = compareRegions(analysisA, analysisB);
    const nationalAvgByType = computeRegionalSourceAverages(regionalSources?.data ?? null);
    const citationMatrix = buildCitationMatrix(
      categoryCitations?.data ?? null,
      resA.data.models ?? [],
      playbookDomain,
      nationalAvgByType
    );

    // Filter self-referential genrank.com domain from founder benchmark strip
    const nationalBenchmarkDomains = (categoryCitations?.data.domains ?? [])
      .filter((d) => !isSelfCitationDomain(d.domain))
      .slice(0, 6);

    const telemetry = mergeTelemetry([
      regionsEnv.telemetry,
      categoriesEnv.telemetry,
      resA.telemetry,
      resB.telemetry,
      histA?.telemetry,
      histB?.telemetry,
      categoryCitations?.telemetry,
      qMetaA?.telemetry,
      qMetaB?.telemetry,
      regionalSources?.telemetry,
    ]);

    return NextResponse.json(
      {
        verdict,
        partialWarnings,
        citationMatrix,
        citationMatrixWeek: categoryCitations?.data.week_start ?? null,
        nationalBenchmarkDomains,
        telemetry,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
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

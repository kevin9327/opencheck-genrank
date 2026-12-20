import { NextRequest, NextResponse } from "next/server";
import { fetchEntityOverview, GenRankError } from "@/lib/genrank-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  const regionId = searchParams.get("regionId")?.trim();

  if (!id || !regionId) {
    return NextResponse.json(
      { error: "조회할 가게 ID와 지역 ID가 필요합니다.", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  try {
    const env = await fetchEntityOverview(id, regionId);
    return NextResponse.json(
      {
        overview: env.data,
        telemetry: env.telemetry,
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
      { error: "가게 상세 정보를 불러오는 중 오류가 발생했습니다.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

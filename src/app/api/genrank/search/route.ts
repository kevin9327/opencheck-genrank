import { NextRequest, NextResponse } from "next/server";
import { fetchEntitySearch, GenRankError } from "@/lib/genrank-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const regionId = searchParams.get("regionId")?.trim() || null;

  if (!q) {
    return NextResponse.json(
      { error: "검색할 가게·병원·브랜드 이름을 입력해 주세요.", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }
  if (q.length > 60) {
    return NextResponse.json(
      { error: "검색어는 60자 이내로 입력해 주세요.", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  try {
    const env = await fetchEntitySearch(q, regionId, 8);
    return NextResponse.json(
      {
        entities: env.data.entities ?? [],
        telemetry: env.telemetry,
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
      { error: "가게 검색 중 오류가 발생했습니다.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

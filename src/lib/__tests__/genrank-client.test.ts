import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearGenRankCacheForTest,
  GenRankError,
  genrankFetch,
  isSundayKst,
} from "../genrank-client";

const ORIGINAL_ENV_KEY = process.env.GENRANK_API_KEY;
const ORIGINAL_FETCH = globalThis.fetch;

describe("genrank-client", () => {
  beforeEach(() => {
    clearGenRankCacheForTest();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T03:00:00Z")); // Monday 12:00 KST
    process.env.GENRANK_API_KEY = "grk_test_live_key_12345";
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = ORIGINAL_FETCH;
    if (ORIGINAL_ENV_KEY === undefined) {
      delete process.env.GENRANK_API_KEY;
    } else {
      process.env.GENRANK_API_KEY = ORIGINAL_ENV_KEY;
    }
  });

  it("detects Sunday KST accurately across UTC boundary", () => {
    // 2026-12-19 15:30 UTC == 2026-12-20 00:30 KST (Sunday)
    expect(isSundayKst(new Date("2026-12-19T15:30:00Z"))).toBe(true);
    // 2026-12-20 14:59 UTC == 2026-12-20 23:59 KST (Sunday)
    expect(isSundayKst(new Date("2026-12-20T14:59:00Z"))).toBe(true);
    // 2026-12-20 15:01 UTC == 2026-12-21 00:01 KST (Monday)
    expect(isSundayKst(new Date("2026-12-20T15:01:00Z"))).toBe(false);
  });

  it("throws MISSING_API_KEY when GENRANK_API_KEY is unset or placeholder", async () => {
    delete process.env.GENRANK_API_KEY;
    await expect(
      genrankFetch("/regions?language=ko", { ttlMs: 1000 })
    ).rejects.toMatchObject({
      name: "GenRankError",
      status: 503,
      code: "MISSING_API_KEY",
    });

    process.env.GENRANK_API_KEY = "grk_your_api_key_here";
    await expect(
      genrankFetch("/regions?language=ko", { ttlMs: 1000 })
    ).rejects.toBeInstanceOf(GenRankError);
  });

  it("sends Bearer auth, parses quota headers, and serves cached response within TTL", async () => {
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true, count: 75 }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ETag: '"etag-v1"',
          "X-Quota-Limit": "1000",
          "X-Quota-Remaining": "998",
          "X-Quota-Month-Limit": "10000",
          "X-Quota-Month-Remaining": "9998",
          "X-RateLimit-Remaining": "59",
        },
      })
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const first = await genrankFetch<{ ok: boolean; count: number }>(
      "/regions?language=ko",
      { ttlMs: 60_000 }
    );
    expect(first.data).toEqual({ ok: true, count: 75 });
    expect(first.telemetry.cacheHit).toBe(false);
    expect(first.telemetry.dailyLimit).toBe(1000);
    expect(first.telemetry.dailyRemaining).toBe(998);
    expect(first.telemetry.monthlyLimit).toBe(10000);
    expect(first.telemetry.isSundayGuard).toBe(false);

    const reqInit = mockFetch.mock.calls[0]?.[1] as RequestInit | undefined;
    expect((reqInit?.headers as Record<string, string>)?.Authorization).toBe(
      "Bearer grk_test_live_key_12345"
    );

    const second = await genrankFetch<{ ok: boolean; count: number }>(
      "/regions?language=ko",
      { ttlMs: 60_000 }
    );
    expect(second.telemetry.cacheHit).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("revalidates with If-None-Match and reuses payload on 304 Not Modified", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: "v1" }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: '"etag-abc"',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: {
            "X-Quota-Remaining": "997",
          },
        })
      );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await genrankFetch("/categories?language=ko", { ttlMs: 1000 });
    vi.advanceTimersByTime(1500);

    const revalidated = await genrankFetch<{ version: string }>(
      "/categories?language=ko",
      { ttlMs: 1000 }
    );

    expect(revalidated.data).toEqual({ version: "v1" });
    expect(revalidated.telemetry.cacheHit).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const secondInit = mockFetch.mock.calls[1]?.[1] as RequestInit | undefined;
    expect((secondInit?.headers as Record<string, string>)?.["If-None-Match"]).toBe(
      '"etag-abc"'
    );
  });

  it("falls back gracefully to stale cached data on 429 or 503", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ saved: "snapshot" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Rate limit", code: "RATE_LIMIT" }), {
          status: 429,
          headers: { "Retry-After": "30" },
        })
      );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await genrankFetch("/runs?language=ko", { ttlMs: 1000 });
    vi.advanceTimersByTime(2000);

    const fallback = await genrankFetch<{ saved: string }>("/runs?language=ko", {
      ttlMs: 1000,
    });
    expect(fallback.data).toEqual({ saved: "snapshot" });
    expect(fallback.telemetry.cacheHit).toBe(true);
    expect(fallback.telemetry.staleAt).not.toBeNull();
  });

  it("propagates GenRankError with upstream status and code when uncached", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: "Not found", code: "QUESTION_NOT_FOUND" }), {
        status: 404,
      })
    ) as unknown as typeof fetch;

    await expect(
      genrankFetch("/questions/missing/results", { ttlMs: 1000 })
    ).rejects.toMatchObject({
      status: 404,
      code: "QUESTION_NOT_FOUND",
    });
  });
});

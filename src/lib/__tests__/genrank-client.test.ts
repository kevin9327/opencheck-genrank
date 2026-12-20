import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearGenRankCacheForTest,
  fetchEntityOverview,
  fetchEntitySearch,
  GenRankError,
  genrankFetch,
  getCacheKeysForTest,
  getCacheSizeForTest,
  isSundayKst,
  mergeTelemetry,
} from "../genrank-client";

const ORIGINAL_ENV_KEY = process.env.GENRANK_API_KEY;
const ORIGINAL_FETCH = globalThis.fetch;

describe("genrank-client v2", () => {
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
    expect(isSundayKst(new Date("2026-12-19T15:30:00Z"))).toBe(true);
    expect(isSundayKst(new Date("2026-12-20T14:59:00Z"))).toBe(true);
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

  it("coalesces concurrent in-flight requests into a single upstream fetch", async () => {
    let resolveFetch!: (val: Response) => void;
    const mockFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const p1 = genrankFetch<{ v: number }>("/same-path", { ttlMs: 60_000 });
    const p2 = genrankFetch<{ v: number }>("/same-path", { ttlMs: 60_000 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    resolveFetch(
      new Response(JSON.stringify({ v: 42 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.data.v).toBe(42);
    expect(r2.data.v).toBe(42);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("evicts the least recently used entry (true LRU) rather than FIFO", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) =>
      new Response(JSON.stringify({ url: String(input) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    // Populate 300 entries (/item-0 ... /item-299)
    for (let i = 0; i < 300; i++) {
      await genrankFetch(`/item-${i}`, { ttlMs: 60_000 });
    }
    expect(getCacheSizeForTest()).toBe(300);

    // Touch /item-0 so it moves to the most-recently-used tail
    await genrankFetch("/item-0", { ttlMs: 60_000 });
    // Insert /item-300 => /item-1 (not /item-0!) must be evicted
    await genrankFetch("/item-300", { ttlMs: 60_000 });

    const keys = getCacheKeysForTest();
    expect(keys.length).toBe(300);
    expect(keys).toContain("/item-0");
    expect(keys).not.toContain("/item-1");
    expect(keys).toContain("/item-300");
  });

  it("merges per-entry telemetry conservatively without global race", () => {
    const merged = mergeTelemetry([
      {
        dailyLimit: 1000,
        dailyRemaining: 980,
        monthlyLimit: 10000,
        monthlyRemaining: 9980,
        rateLimitRemaining: 50,
        isSundayGuard: false,
        cacheHit: true,
        staleAt: null,
      },
      {
        dailyLimit: 1000,
        dailyRemaining: 975,
        monthlyLimit: 10000,
        monthlyRemaining: 9975,
        rateLimitRemaining: 42,
        isSundayGuard: true,
        cacheHit: false,
        staleAt: "2026-12-20T00:00:00Z",
      },
    ]);
    expect(merged.dailyRemaining).toBe(975);
    expect(merged.monthlyRemaining).toBe(9975);
    expect(merged.rateLimitRemaining).toBe(42);
    expect(merged.isSundayGuard).toBe(true);
    expect(merged.cacheHit).toBe(false);
    expect(merged.staleAt).toBe("2026-12-20T00:00:00Z");
  });

  it("revalidates with If-None-Match and reuses payload on 304 Not Modified", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: "v1" }), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"etag-abc"' },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: { "X-Quota-Remaining": "997" },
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
    const secondInit = mockFetch.mock.calls[1]?.[1] as RequestInit | undefined;
    expect((secondInit?.headers as Record<string, string>)?.["If-None-Match"]).toBe('"etag-abc"');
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

    const fallback = await genrankFetch<{ saved: string }>("/runs?language=ko", { ttlMs: 1000 });
    expect(fallback.data).toEqual({ saved: "snapshot" });
    expect(fallback.telemetry.cacheHit).toBe(true);
    expect(fallback.telemetry.staleAt).not.toBeNull();
  });

  it("returns localized Korean Retry-After message when uncached 429 occurs", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: "Rate limited", code: "RATE_LIMITED" }), {
        status: 429,
        headers: { "Retry-After": "45" },
      })
    ) as unknown as typeof fetch;

    await expect(
      genrankFetch("/questions/busy/results", { ttlMs: 1000 })
    ).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      retryAfterSec: 45,
      message: expect.stringContaining("45초"),
    });
  });

  it("encodes Hangul queries in fetchEntitySearch and allows optional regionId in overview", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) =>
      new Response(JSON.stringify({ entities: [{ id: "e1", slug: "s1", name: "어퍼앤언더" }], url: String(input) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await fetchEntitySearch("어퍼앤언더", "reg-1", 8);
    const searchUrl = String(mockFetch.mock.calls[0]?.[0]);
    expect(searchUrl).toContain("/entities/search?");
    expect(searchUrl).toContain("language=ko");
    expect(searchUrl).toContain("region_id=reg-1");

    await fetchEntityOverview("e1", null);
    const overviewUrl = String(mockFetch.mock.calls[1]?.[0]);
    expect(overviewUrl).toContain("/entities/e1/overview?language=ko");
    expect(overviewUrl).not.toContain("region_id=");
  });
});

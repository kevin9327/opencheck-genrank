import type {
  CategoriesResponse,
  CategoryCitationsResponse,
  QuestionResultsResponse,
  QuotaTelemetry,
  RegionsResponse,
  RunsResponse,
} from "./types";

const BASE_URL = "https://www.genrank.com/api/v2";
const MAX_CACHE_ENTRIES = 250;

export class GenRankError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSec: number | null;

  constructor(
    message: string,
    status: number,
    code: string,
    retryAfterSec: number | null = null
  ) {
    super(message);
    this.name = "GenRankError";
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

interface CacheEntry<T> {
  data: T;
  etag: string | null;
  fetchedAt: number;
  expiresAt: number;
  staleAt: string | null;
}

interface FetchEnvelope<T> {
  data: T;
  telemetry: QuotaTelemetry;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
let latestQuota: Omit<QuotaTelemetry, "cacheHit" | "staleAt"> = {
  dailyLimit: null,
  dailyRemaining: null,
  monthlyLimit: null,
  monthlyRemaining: null,
  rateLimitRemaining: null,
  isSundayGuard: false,
};

/**
 * GenRank API v2.11.1 drops hackathon keys back to 100 req/day on Sundays (KST).
 * Detect Sunday KST so the server automatically extends cache TTLs.
 */
export function isSundayKst(now: Date = new Date()): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "short",
  }).format(now);
  return weekday === "Sun";
}

function getApiKey(): string {
  const key = process.env.GENRANK_API_KEY?.trim();
  if (!key || key === "grk_your_api_key_here") {
    throw new GenRankError(
      "서버 환경변수 GENRANK_API_KEY가 설정되지 않았습니다. .env.local에 GenRank API 키(grk_...)를 설정해 주세요.",
      503,
      "MISSING_API_KEY"
    );
  }
  return key;
}

function parseIntHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function setCacheEntry<T>(key: string, entry: CacheEntry<T>): void {
  if (memoryCache.size >= MAX_CACHE_ENTRIES && !memoryCache.has(key)) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, entry as CacheEntry<unknown>);
}

export async function genrankFetch<T>(
  pathWithQuery: string,
  options: { ttlMs: number; sundayTtlMs?: number }
): Promise<FetchEnvelope<T>> {
  const sunday = isSundayKst();
  const effectiveTtl = sunday ? (options.sundayTtlMs ?? options.ttlMs * 4) : options.ttlMs;
  const now = Date.now();
  const cached = memoryCache.get(pathWithQuery) as CacheEntry<T> | undefined;

  if (cached && now < cached.expiresAt) {
    return {
      data: cached.data,
      telemetry: {
        ...latestQuota,
        isSundayGuard: sunday,
        cacheHit: true,
        staleAt: cached.staleAt,
      },
    };
  }

  const apiKey = getApiKey();
  const url = `${BASE_URL}${pathWithQuery}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  };
  if (cached?.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    if (cached) {
      return {
        data: cached.data,
        telemetry: {
          ...latestQuota,
          isSundayGuard: sunday,
          cacheHit: true,
          staleAt: cached.staleAt ?? new Date(cached.fetchedAt).toISOString(),
        },
      };
    }
    throw new GenRankError(
      "GenRank.com API 응답이 지연되거나 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.",
      503,
      "NETWORK_TIMEOUT",
      5
    );
  }

  const dailyLimit = parseIntHeader(res.headers, "X-Quota-Limit");
  const dailyRemaining = parseIntHeader(res.headers, "X-Quota-Remaining");
  const monthlyLimit = parseIntHeader(res.headers, "X-Quota-Month-Limit");
  const monthlyRemaining = parseIntHeader(res.headers, "X-Quota-Month-Remaining");
  const rateLimitRemaining = parseIntHeader(res.headers, "X-RateLimit-Remaining");
  const retryAfter = parseIntHeader(res.headers, "Retry-After");
  const staleHeader = res.headers.get("X-GenRank-Stale");

  latestQuota = {
    dailyLimit: dailyLimit ?? latestQuota.dailyLimit,
    dailyRemaining: dailyRemaining ?? latestQuota.dailyRemaining,
    monthlyLimit: monthlyLimit ?? latestQuota.monthlyLimit,
    monthlyRemaining: monthlyRemaining ?? latestQuota.monthlyRemaining,
    rateLimitRemaining: rateLimitRemaining ?? latestQuota.rateLimitRemaining,
    isSundayGuard: sunday,
  };

  if (res.status === 304 && cached) {
    const refreshed: CacheEntry<T> = {
      ...cached,
      fetchedAt: now,
      expiresAt: now + effectiveTtl,
    };
    setCacheEntry(pathWithQuery, refreshed);
    return {
      data: cached.data,
      telemetry: {
        ...latestQuota,
        cacheHit: true,
        staleAt: cached.staleAt,
      },
    };
  }

  if (!res.ok) {
    // Graceful stale fallback on 429 or 503 if we already hold a cached answer
    if ((res.status === 429 || res.status === 503) && cached) {
      return {
        data: cached.data,
        telemetry: {
          ...latestQuota,
          cacheHit: true,
          staleAt: cached.staleAt ?? new Date(cached.fetchedAt).toISOString(),
        },
      };
    }

    let errCode = `HTTP_${res.status}`;
    let errMsg = `GenRank.com API 오류 (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; code?: string };
      if (body.code) errCode = body.code;
      if (body.error) errMsg = body.error;
    } catch {
      // Ignore non-JSON error body
    }

    throw new GenRankError(errMsg, res.status, errCode, retryAfter);
  }

  const data = (await res.json()) as T;
  const etag = res.headers.get("ETag");

  setCacheEntry(pathWithQuery, {
    data,
    etag,
    fetchedAt: now,
    expiresAt: now + effectiveTtl,
    staleAt: staleHeader,
  });

  return {
    data,
    telemetry: {
      ...latestQuota,
      cacheHit: false,
      staleAt: staleHeader,
    },
  };
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export function fetchRegionsKo() {
  return genrankFetch<RegionsResponse>("/regions?language=ko", {
    ttlMs: 6 * HOUR,
    sundayTtlMs: 24 * HOUR,
  });
}

export function fetchCategoriesKo() {
  return genrankFetch<CategoriesResponse>("/categories?language=ko&limit=1000", {
    ttlMs: 6 * HOUR,
    sundayTtlMs: 24 * HOUR,
  });
}

export function fetchRegionalRunsKo() {
  return genrankFetch<RunsResponse>("/runs?language=ko&scope=regional&weeks=4", {
    ttlMs: 5 * MIN,
    sundayTtlMs: 30 * MIN,
  });
}

export function fetchRegionalQuestionResults(leafKey: string, regionSlug: string, regionId: string) {
  const slug = `${leafKey}--${regionSlug}`;
  const query = new URLSearchParams({
    language: "ko",
    region_id: regionId,
  });
  return genrankFetch<QuestionResultsResponse>(
    `/questions/${encodeURIComponent(slug)}/results?${query.toString()}`,
    {
      ttlMs: 30 * MIN,
      sundayTtlMs: 6 * HOUR,
    }
  );
}

export function fetchCategoryCitationsKo(leafKey: string) {
  return genrankFetch<CategoryCitationsResponse>(
    `/categories/${encodeURIComponent(leafKey)}/citations?language=ko&limit=10&urls=2`,
    {
      ttlMs: 2 * HOUR,
      sundayTtlMs: 12 * HOUR,
    }
  );
}

export function clearGenRankCacheForTest(): void {
  memoryCache.clear();
}

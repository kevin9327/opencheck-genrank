import type {
  CategoriesResponse,
  CategoryCitationsResponse,
  CategoryQuestionsResponse,
  EntityOverviewResponse,
  EntitySearchResponse,
  MethodologyResponse,
  QuestionHistoryResponse,
  QuestionResultsResponse,
  QuotaTelemetry,
  RegionalSourcesResponse,
  RegionsResponse,
  RunsResponse,
} from "./types";

const BASE_URL = "https://www.genrank.com/api/v2";
const MAX_CACHE_ENTRIES = 300;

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
  quota: Omit<QuotaTelemetry, "cacheHit" | "staleAt">;
}

export interface FetchEnvelope<T> {
  data: T;
  telemetry: QuotaTelemetry;
}

// True LRU cache backed by Map insertion order (refreshed on every cache hit)
const memoryCache = new Map<string, CacheEntry<unknown>>();
// In-flight request coalescing so concurrent callers share 1 upstream request
const inFlight = new Map<string, Promise<FetchEnvelope<unknown>>>();

/**
 * GenRank API v2 drops hackathon keys back to 100 req/day on Sundays (KST).
 * Detect Sunday KST so cache TTLs automatically extend.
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
      "서버 환경변수 GENRANK_API_KEY가 설정되지 않았습니다. .env.local 또는 배포 환경변수에 GenRank API 키(grk_...)를 설정해 주세요.",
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

function getLruEntry<T>(key: string): CacheEntry<T> | undefined {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  // Refresh recency for true LRU eviction
  memoryCache.delete(key);
  memoryCache.set(key, entry as CacheEntry<unknown>);
  return entry;
}

function setLruEntry<T>(key: string, entry: CacheEntry<T>): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, entry as CacheEntry<unknown>);
}

function emptyQuota(sunday: boolean): Omit<QuotaTelemetry, "cacheHit" | "staleAt"> {
  return {
    dailyLimit: null,
    dailyRemaining: null,
    monthlyLimit: null,
    monthlyRemaining: null,
    rateLimitRemaining: null,
    isSundayGuard: sunday,
  };
}

export function mergeTelemetry(list: Array<QuotaTelemetry | null | undefined>): QuotaTelemetry {
  const valid = list.filter((t): t is QuotaTelemetry => Boolean(t));
  if (valid.length === 0) {
    return {
      ...emptyQuota(isSundayKst()),
      cacheHit: false,
      cacheHitCount: 0,
      totalSubRequests: 0,
      staleAt: null,
    };
  }
  const minNullable = (vals: Array<number | null>): number | null => {
    const nums = vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return nums.length > 0 ? Math.min(...nums) : null;
  };
  const maxNullable = (vals: Array<number | null>): number | null => {
    const nums = vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return nums.length > 0 ? Math.max(...nums) : null;
  };
  const hitCount = valid.filter((v) => v.cacheHit).length;
  return {
    dailyLimit: maxNullable(valid.map((v) => v.dailyLimit)),
    dailyRemaining: minNullable(valid.map((v) => v.dailyRemaining)),
    monthlyLimit: maxNullable(valid.map((v) => v.monthlyLimit)),
    monthlyRemaining: minNullable(valid.map((v) => v.monthlyRemaining)),
    rateLimitRemaining: minNullable(valid.map((v) => v.rateLimitRemaining)),
    isSundayGuard: valid.some((v) => v.isSundayGuard),
    cacheHit: hitCount === valid.length,
    cacheHitCount: hitCount,
    totalSubRequests: valid.length,
    staleAt: valid.map((v) => v.staleAt).find(Boolean) ?? null,
  };
}

export async function genrankFetch<T>(
  pathWithQuery: string,
  options: { ttlMs: number; sundayTtlMs?: number }
): Promise<FetchEnvelope<T>> {
  const sunday = isSundayKst();
  const effectiveTtl = sunday ? (options.sundayTtlMs ?? options.ttlMs * 4) : options.ttlMs;
  const now = Date.now();
  const cached = getLruEntry<T>(pathWithQuery);

  if (cached && now < cached.expiresAt) {
    return {
      data: cached.data,
      telemetry: {
        ...cached.quota,
        isSundayGuard: sunday,
        cacheHit: true,
        staleAt: cached.staleAt,
      },
    };
  }

  // Coalesce concurrent upstream fetches for the same path
  const existingFlight = inFlight.get(pathWithQuery);
  if (existingFlight) {
    return existingFlight as Promise<FetchEnvelope<T>>;
  }

  const promise = (async (): Promise<FetchEnvelope<T>> => {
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
            ...cached.quota,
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

    const quota: Omit<QuotaTelemetry, "cacheHit" | "staleAt"> = {
      dailyLimit: parseIntHeader(res.headers, "X-Quota-Limit") ?? cached?.quota.dailyLimit ?? null,
      dailyRemaining:
        parseIntHeader(res.headers, "X-Quota-Remaining") ?? cached?.quota.dailyRemaining ?? null,
      monthlyLimit:
        parseIntHeader(res.headers, "X-Quota-Month-Limit") ?? cached?.quota.monthlyLimit ?? null,
      monthlyRemaining:
        parseIntHeader(res.headers, "X-Quota-Month-Remaining") ??
        cached?.quota.monthlyRemaining ??
        null,
      rateLimitRemaining:
        parseIntHeader(res.headers, "X-RateLimit-Remaining") ??
        cached?.quota.rateLimitRemaining ??
        null,
      isSundayGuard: sunday,
    };
    const retryAfter = parseIntHeader(res.headers, "Retry-After");
    const staleHeader = res.headers.get("X-GenRank-Stale");

    if (res.status === 304 && cached) {
      const refreshed: CacheEntry<T> = {
        ...cached,
        fetchedAt: now,
        expiresAt: now + effectiveTtl,
        quota,
      };
      setLruEntry(pathWithQuery, refreshed);
      return {
        data: cached.data,
        telemetry: {
          ...quota,
          cacheHit: true,
          staleAt: cached.staleAt,
        },
      };
    }

    if (!res.ok) {
      if ((res.status === 429 || res.status === 503) && cached) {
        return {
          data: cached.data,
          telemetry: {
            ...quota,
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
        // Ignore non-JSON error bodies
      }

      if (res.status === 429) {
        errMsg = retryAfter
          ? `분당 호출 한도(요청 과다)에 도달했습니다. 약 ${retryAfter}초 뒤에 다시 시도해 주세요.`
          : "API 호출 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.";
      }

      throw new GenRankError(errMsg, res.status, errCode, retryAfter);
    }

    const data = (await res.json()) as T;
    const etag = res.headers.get("ETag");

    setLruEntry(pathWithQuery, {
      data,
      etag,
      fetchedAt: now,
      expiresAt: now + effectiveTtl,
      staleAt: staleHeader,
      quota,
    });

    return {
      data,
      telemetry: {
        ...quota,
        cacheHit: false,
        staleAt: staleHeader,
      },
    };
  })().finally(() => {
    inFlight.delete(pathWithQuery);
  });

  inFlight.set(pathWithQuery, promise as Promise<FetchEnvelope<unknown>>);
  return promise;
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export function fetchRegionsKo() {
  return genrankFetch<RegionsResponse>("/regions?language=ko", {
    ttlMs: 12 * HOUR,
    sundayTtlMs: 24 * HOUR,
  });
}

export function fetchCategoriesKo() {
  return genrankFetch<CategoriesResponse>("/categories?language=ko&limit=1000", {
    ttlMs: 12 * HOUR,
    sundayTtlMs: 24 * HOUR,
  });
}

export function fetchRegionalRunsKo() {
  return genrankFetch<RunsResponse>("/runs?language=ko&scope=regional&weeks=4", {
    ttlMs: 10 * MIN,
    sundayTtlMs: 60 * MIN,
  });
}

export function fetchMethodologyKo() {
  return genrankFetch<MethodologyResponse>("/methodology?language=ko", {
    ttlMs: 24 * HOUR,
    sundayTtlMs: 48 * HOUR,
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
      ttlMs: 60 * MIN,
      sundayTtlMs: 12 * HOUR,
    }
  );
}

export function fetchQuestionHistory(
  leafKey: string,
  regionSlug: string,
  regionId: string,
  weeks = 12
) {
  const slug = `${leafKey}--${regionSlug}`;
  const query = new URLSearchParams({
    weeks: String(weeks),
    language: "ko",
    region_id: regionId,
  });
  return genrankFetch<QuestionHistoryResponse>(
    `/questions/${encodeURIComponent(slug)}/history?${query.toString()}`,
    {
      ttlMs: 6 * HOUR,
      sundayTtlMs: 24 * HOUR,
    }
  );
}

export function fetchCategoryCitationsKo(leafKey: string) {
  return genrankFetch<CategoryCitationsResponse>(
    `/categories/${encodeURIComponent(leafKey)}/citations?language=ko&limit=8&urls=2`,
    {
      ttlMs: 6 * HOUR,
      sundayTtlMs: 24 * HOUR,
    }
  );
}

export function fetchCategoryQuestionMeta(leafKey: string, regionId: string) {
  const query = new URLSearchParams({
    language: "ko",
    region_id: regionId,
    limit: "200",
  });
  return genrankFetch<CategoryQuestionsResponse>(
    `/categories/${encodeURIComponent(leafKey)}/questions?${query.toString()}`,
    {
      ttlMs: 24 * HOUR,
      sundayTtlMs: 48 * HOUR,
    }
  );
}

export function fetchEntityOverview(entityId: string, regionId?: string | null) {
  const query = new URLSearchParams({
    language: "ko",
  });
  if (regionId) {
    query.set("region_id", regionId);
  }
  return genrankFetch<EntityOverviewResponse>(
    `/entities/${encodeURIComponent(entityId)}/overview?${query.toString()}`,
    {
      ttlMs: 12 * HOUR,
      sundayTtlMs: 24 * HOUR,
    }
  );
}

export function fetchEntitySearch(q: string, regionId?: string | null, limit = 8) {
  const query = new URLSearchParams({
    q: q.trim(),
    language: "ko",
    limit: String(limit),
  });
  if (regionId) {
    query.set("region_id", regionId);
  }
  return genrankFetch<EntitySearchResponse>(`/entities/search?${query.toString()}`, {
    ttlMs: 10 * MIN,
    sundayTtlMs: 60 * MIN,
  });
}

export function fetchRegionalSourcesKo() {
  return genrankFetch<RegionalSourcesResponse>("/sources?language=ko&scope=regional", {
    ttlMs: 24 * HOUR,
    sundayTtlMs: 48 * HOUR,
  });
}

export function clearGenRankCacheForTest(): void {
  memoryCache.clear();
  inFlight.clear();
}

export function getCacheSizeForTest(): number {
  return memoryCache.size;
}

export function getCacheKeysForTest(): string[] {
  return Array.from(memoryCache.keys());
}

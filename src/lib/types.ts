export type SourceType =
  | "portal"
  | "social"
  | "community"
  | "directory"
  | "shopping"
  | "media"
  | "reference"
  | "public"
  | "other";

export interface CategoryLeader {
  id: string;
  slug: string;
  name: string;
  score: number;
}

export interface CategoryItem {
  key: string;
  name_ko: string;
  name_en: string;
  level: number;
  geo_mode: "city" | "metro" | "country";
  parent_key: string | null;
  questions: number;
  regional_questions: number;
  brands: number;
  leaders?: CategoryLeader[];
}

export interface CategoriesResponse {
  meta?: Record<string, unknown>;
  total: number;
  categories: CategoryItem[];
}

export interface RegionLeaf {
  key: string;
  published: boolean;
  weeks_measured: number;
}

export interface RegionItem {
  id: string;
  slug: string;
  level: "sido" | "sigungu" | "district";
  parent_id: string | null;
  name_ko: string;
  name_en: string;
  aliases?: string[];
  leaves: RegionLeaf[];
}

export interface RegionsResponse {
  meta?: Record<string, unknown>;
  regions: RegionItem[];
}

export interface ModelSurface {
  model_id: string;
  name: string;
  provider?: string;
  weight: number;
  web_search?: boolean;
  collection?: "api" | "serp";
}

export interface ResponseEntity {
  id: string;
  slug: string;
  name: string;
  rank: number;
  role?: "answer";
}

export interface ResponseCitation {
  url: string;
  domain: string;
  title?: string | null;
  type?: SourceType | string | null;
}

export interface QuestionModelResponse {
  model_id: string;
  measured_at?: string;
  week_start?: string;
  route?: string;
  response_text: string;
  entities: ResponseEntity[];
  citations: ResponseCitation[];
  status: "ok" | "empty" | "failed";
}

export interface Cell4W {
  model_id: string;
  trials: number;
  mentions: number;
  mean_rank: number | null;
  cited?: number | null;
  entity_id: string;
}

export interface QuestionResultsResponse {
  meta?: {
    generated_at?: string;
    methodology_version?: string;
    [key: string]: unknown;
  };
  question: {
    id: string;
    slug: string;
    text: string;
    status: "active" | "retired";
    replaced_by?: string | null;
    region_id?: string | null;
    intent?: string;
    topic?: string;
    categories?: string[];
  };
  week_start: string;
  methodology_version: string;
  models: ModelSurface[];
  responses: QuestionModelResponse[];
  cells_4w?: {
    from_week: string;
    to_week: string;
    cells: Cell4W[];
  };
  entities: Array<{
    id: string;
    slug: string;
    name: string;
  }>;
}

export interface RunRecord {
  id: string;
  week_start: string;
  scope: "national" | "regional";
  language: "ko" | "en" | null;
  trigger_type?: string;
  status: "running" | "completed" | "failed";
  questions_total?: number;
  questions_completed?: number;
  started_at?: string;
  completed_at?: string;
}

export interface RunsResponse {
  meta?: Record<string, unknown>;
  runs: RunRecord[];
}

export interface CategoryCitationsResponse {
  meta?: Record<string, unknown>;
  category: {
    key: string;
    name_ko: string;
    name_en: string;
  };
  week_start: string;
  weeks?: string[];
  domains: Array<{
    domain: string;
    type: SourceType | string;
    responses: number;
    questions: number;
    urls?: Array<{ url: string; title?: string; responses: number }>;
  }>;
}

export interface QuotaTelemetry {
  dailyLimit: number | null;
  dailyRemaining: number | null;
  monthlyLimit: number | null;
  monthlyRemaining: number | null;
  rateLimitRemaining: number | null;
  isSundayGuard: boolean;
  cacheHit: boolean;
  staleAt: string | null;
}

/* ---------- OpenCheck Domain Analytics Types ---------- */

export interface EntityScoreRow {
  id: string;
  slug: string;
  name: string;
  rank: number;
  currentWeekScore: number;
  weightedShare4w: number; // 0..1
  mentions4w: number;
  trials4w: number;
  inclusionRate4w: number; // 0..1
  meanRank4w: number | null;
  modelRanks: Record<string, number | null>;
  modelMentions4w: Record<string, { mentions: number; trials: number }>;
}

export interface CitationTypeStat {
  type: SourceType;
  labelKo: string;
  count: number;
  share: number; // 0..1
  actionHint: string;
}

export interface CitationDomainStat {
  domain: string;
  type: SourceType;
  count: number;
  share: number;
  sampleUrls: Array<{ url: string; title: string }>;
}

export interface ModelVerdictRow {
  modelId: string;
  name: string;
  weightPct: number;
  collection: "api" | "serp";
  status: "ok" | "empty" | "failed";
  topEntities: ResponseEntity[];
  citationCount: number;
  responseExcerpt: string;
  responseText: string;
  citations: ResponseCitation[];
}

export interface RegionAnalysis {
  regionId: string;
  regionSlug: string;
  regionNameKo: string;
  leafKey: string;
  leafNameKo: string;
  questionSlug: string;
  questionText: string;
  weekStart: string;
  windowFrom: string;
  windowTo: string;
  methodologyVersion: string;
  activeModelCount: number;
  totalEntities4w: number;
  /** 0 (open) .. 100 (monopolized) */
  hhiIndex: number;
  top3SharePct: number;
  /** 0 (unanimous) .. 100 (fragmented/open niche) */
  disagreementIndex: number;
  distinctLeadersCount: number;
  /** 0 .. 100 share of citations from founder-accessible channels */
  citationOpennessPct: number;
  /** Composite 0..100 higher = easier for a new shop to break into AI recommendations */
  entryOpportunityScore: number;
  entryGrade: "진입 유망" | "틈새 공략" | "경쟁 치열" | "철옹성";
  incumbents: EntityScoreRow[];
  models: ModelVerdictRow[];
  citationTypes: CitationTypeStat[];
  topDomains: CitationDomainStat[];
  totalCitations: number;
  marketingPriorities: string[];
}

export interface ComparisonVerdict {
  winner: "A" | "B" | "TIE";
  scoreGap: number;
  headline: string;
  reasons: string[];
  cautions: string[];
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

export interface SimulationOutcome {
  simulatedScore: number;
  predictedRank: number;
  totalRanked: number;
  beatsEntities: string[];
  gapToTop1: number;
  gapToTop3: number;
}

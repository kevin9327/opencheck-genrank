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

export type PlaybookDomain = "medical" | "fnb" | "beauty_fitness" | "general";

export interface RegionLeafRef {
  key: string;
  weeks_measured: number;
  published?: boolean;
}

export interface RegionItem {
  id: string;
  slug: string;
  name_ko: string;
  name_en: string;
  level: string;
  parent_id?: string | null;
  leaves: RegionLeafRef[];
}

export interface RegionsResponse {
  regions: RegionItem[];
}

export interface CategoryItem {
  key: string;
  name_ko: string;
  name_en: string;
  level: number;
  parent_key?: string | null;
  geo_mode?: string | null;
}

export interface CategoriesResponse {
  categories: CategoryItem[];
}

export interface RunSummary {
  week_start: string;
  status: string;
  questions_total?: number;
  questions_completed?: number;
  completed_at?: string | null;
}

export interface RunsResponse {
  runs: RunSummary[];
}

export interface MethodologyResponse {
  current?: {
    version: string;
    effective_from?: string | null;
  };
  next?: {
    version: string;
    effective_from?: string | null;
    announced?: string | null;
  } | null;
  question_rank_formula?: string | null;
  publish_gate?: Record<string, unknown> | null;
  url?: string | null;
}

export interface ModelSurface {
  model_id: string;
  name: string;
  weight: number;
  collection: "api" | "serp";
  web_search?: boolean;
}

export interface RankedEntityRef {
  id: string;
  slug: string;
  name: string;
  rank: number;
  role?: "answer" | "mention";
}

export interface CitationItem {
  url: string;
  domain: string;
  title?: string | null;
  type?: SourceType | string | null;
}

export interface ModelResponseItem {
  model_id: string;
  response_text: string;
  entities: RankedEntityRef[];
  citations: CitationItem[];
  status: "ok" | "empty" | "failed" | "timeout" | string;
}

export interface Cell4wItem {
  entity_id: string;
  model_id: string;
  mentions: number;
  trials: number;
  mean_rank: number | null;
  cited?: number;
}

export interface QuestionResultsResponse {
  question: {
    id: string;
    slug: string;
    text: string;
    status: string;
    region_id?: string | null;
    replaced_by?: string | null;
  };
  week_start: string;
  methodology_version: string;
  models: ModelSurface[];
  responses: ModelResponseItem[];
  entities: Array<{ id: string; slug: string; name: string }>;
  cells_4w?: {
    from_week: string;
    to_week: string;
    cells: Cell4wItem[];
  } | null;
}

export interface HistoryPoint {
  week_start: string;
  entity_id: string;
  model_id: string;
  mentioned: boolean;
  rank: number | null;
}

export interface QuestionHistoryResponse {
  question: {
    slug: string;
    status: string;
  };
  entities: Array<{ id: string; slug: string; name: string }>;
  points: HistoryPoint[];
}

export interface CategoryCitationByModel {
  model_id: string;
  responses: number;
  questions: number;
  answers: number;
}

export interface CategoryCitationTypeRow {
  type: SourceType | string;
  by_model: CategoryCitationByModel[];
}

export interface CategoryCitationsResponse {
  category?: {
    key: string;
    name_ko: string;
    name_en?: string;
  };
  week_start?: string;
  weeks?: string[];
  answers?: Array<{
    model_id: string;
    asked: number;
    answers: number;
    cited_answers: number;
  }>;
  types?: CategoryCitationTypeRow[];
  domains?: Array<{
    domain: string;
    type: SourceType | string;
    responses: number;
    questions: number;
    models?: number;
    urls?: Array<{ url: string; title?: string | null; responses?: number }>;
    by_model?: CategoryCitationByModel[];
  }>;
}

export interface CategoryQuestionMeta {
  id: string;
  slug: string;
  text: string;
  status: string;
  region_id?: string | null;
  rank?: {
    score?: number | null;
    search_component?: number | null;
    basis?: string | null;
  } | null;
  signals?: {
    naver_pc?: number | null;
    naver_mobile?: number | null;
    google?: number | null;
    fetched_at?: string | null;
  } | null;
  first_measured_week?: string | null;
  weeks_measured?: number | null;
  gate?: {
    published?: boolean;
    entities?: number;
    models_agreeing?: number;
    weeks?: number;
  } | null;
}

export interface CategoryQuestionsResponse {
  total: number;
  questions: CategoryQuestionMeta[];
}

export interface EntityOverviewResponse {
  entity: {
    id: string;
    slug: string;
    name: string;
    type?: string | null;
    description?: string | null;
    aliases?: string[];
    parent?: { id: string; slug: string; name: string } | null;
    parent_entity_id?: string | null;
    region?: { id: string; slug: string; level?: string; name_ko?: string; name_en?: string } | null;
  };
  categories?: Array<{
    category_key?: string;
    key?: string;
    name_ko?: string;
    rank?: number;
    score?: number;
  }>;
  co_mentions?: Array<{
    id?: string;
    entity_id?: string;
    name?: string;
    slug?: string;
    answers?: number;
    questions?: number;
    surfaces?: number;
    count?: number;
    share?: number;
  }>;
  sources?: Array<{
    domain: string;
    type?: string;
    answers?: number;
    questions?: number;
    surfaces?: number;
    responses?: number;
    count?: number;
  }>;
  regions?: Array<{
    region_id: string;
    region_slug: string;
    category_key: string;
    rank: number;
    score: number;
    week_start: string;
  }>;
  questions?: Array<{
    slug: string;
    text: string;
    status: string;
    from_week?: string;
    to_week?: string;
    inclusion_rate_4w?: number;
    mean_rank?: number | null;
    models?: Array<{
      model_id: string;
      trials: number;
      mentions: number;
      mean_rank: number | null;
      cited?: number | null;
    }>;
  }>;
  trend?: Array<{
    week_start: string;
    rank?: number | null;
    score?: number | null;
  }>;
  partial?: boolean | unknown[];
}

export interface EntitySearchItem {
  id: string;
  slug: string;
  name: string;
  type?: string | null;
  aliases?: string[];
  website?: string | null;
  region_id?: string | null;
  parent_entity_id?: string | null;
  categories?: Array<{ key: string; name_ko: string; name_en?: string }>;
  score_summary?: {
    inclusion_rate_4w?: number;
    trials_4w?: number;
    mentions_4w?: number;
    questions?: number;
  } | null;
  match?: { kind?: string; score?: number } | null;
}

export interface EntitySearchResponse {
  entities: EntitySearchItem[];
}

export interface RegionalSourcesResponse {
  scope?: string;
  week_start?: string;
  types?: CategoryCitationTypeRow[];
}

/* ---- Derived Domain Analytics Types ---- */

export interface EntityScoreRow {
  rank: number;
  rank4w: number;
  id: string;
  slug: string;
  name: string;
  currentWeekScore: number;
  weightedShare4w: number;
  mentions4w: number;
  trials4w: number;
  inclusionRate4w: number;
  meanRank4w: number | null;
  modelRanks: Record<string, number | null>;
  modelMentions4w: Record<string, { mentions: number; trials: number }>;
}

export interface ModelVerdictRow {
  modelId: string;
  name: string;
  rawWeight: number;
  weightPct: number;
  collection: "api" | "serp";
  status: string;
  topEntities: RankedEntityRef[];
  citationCount: number;
  responseExcerpt: string;
  responseText: string;
  citations: CitationItem[];
}

export interface CitationTypeStat {
  type: SourceType;
  labelKo: string;
  responsesWithType: number;
  totalAnswers: number;
  share: number;
  actionHint: string;
  accessible: boolean;
}

export interface CitationDomainStat {
  domain: string;
  type: SourceType;
  count: number;
  share: number;
  sampleUrls: Array<{ url: string; title: string }>;
}

export interface CitationMatrixRow {
  type: SourceType;
  labelKo: string;
  totalSharePct: number;
  nationalAvgPct?: number | null;
  deltaVsNationalPct?: number | null;
  cells: Array<{
    modelId: string;
    modelShort: string;
    responses: number;
    answers: number;
    sharePct: number;
  }>;
}

export interface HistoryEntitySeries {
  entityId: string;
  name: string;
  weeks: Array<{ weekStart: string; rank: number | null; mentionShare: number }>;
  streakAtTop1: number;
  bestRank: number;
  latestRank: number | null;
  isNewEntrant: boolean;
}

export interface HistoryAnalysis {
  weeks: string[];
  top1StreakWeeks: number;
  top1CurrentName: string | null;
  uniqueLeadersCount: number;
  top5TurnoverPct: number;
  newEntrantsTop5Count: number;
  series: HistoryEntitySeries[];
}

export interface DemandSnapshot {
  rankScore: number | null;
  naverPc: number | null;
  naverMobile: number | null;
  google: number | null;
  published: boolean;
  weeksMeasured: number | null;
  modelsAgreeing: number | null;
  firstMeasuredWeek: string | null;
}

export interface RegionAnalysis {
  regionId: string;
  regionSlug: string;
  regionNameKo: string;
  leafKey: string;
  leafNameKo: string;
  playbookDomain: PlaybookDomain;
  questionSlug: string;
  questionText: string;
  questionStatus: string;
  replacedBy: string | null;
  weekStart: string;
  windowFrom: string;
  windowTo: string;
  methodologyVersion: string;
  activeModelCount: number;
  totalModelCount: number;
  totalEntities4w: number;
  /** Standard DOJ/FTC Herfindahl-Hirschman Index (0..10000) computed on 4w weighted shares */
  hhiClassic: number;
  hhiBand: "분산" | "보통 집중" | "고집중";
  /** Effective number of competitors: 1 / sum(s_i^2) */
  effectiveCompetitors: number;
  /** True 4-week Top 3 concentration ratio (0..100%) sorted by 4w share */
  top3SharePct: number;
  top1InclusionPct: number;
  disagreementIndex: number;
  distinctLeadersCount: number;
  /** Distinct responses citing actionable channels (excluding other/media/reference/public) */
  citationOpennessPct: number;
  /** Entrenchment score (0..100, higher = harder to displace incumbents) */
  entrenchmentScore: number;
  /** Calibrated AI Recommendation Gap Index (0..100, higher = relatively more room in AI recommendations) */
  entryGapScore: number;
  entryGrade: "틈새 뚜렷" | "선별 진입" | "경쟁 치열" | "고착 철옹성";
  /** Honest 2-axis quadrant combining incumbent entrenchment (50 split) vs GenRank rankScore (40 split) */
  marketQuadrant:
    | "고수요·고분산 격전지"
    | "고수요·고착 격전지"
    | "저수요·저고착 니치"
    | "저수요·고착 주의"
    | "수요 미측정·참고";
  usedHistoryInScore: boolean;
  incumbents: EntityScoreRow[];
  models: ModelVerdictRow[];
  citationTypes: CitationTypeStat[];
  topDomains: CitationDomainStat[];
  totalCitations: number;
  totalAnsweredModels: number;
  marketingPriorities: string[];
  complianceNote: string | null;
  history: HistoryAnalysis | null;
  demand: DemandSnapshot | null;
}

export interface ComparisonVerdict {
  winner: "A" | "B" | "TIE";
  scoreGap: number;
  headline: string;
  takeaway: string;
  reasons: string[];
  cautions: string[];
  dataSkewWarnings: string[];
  regionA: RegionAnalysis;
  regionB: RegionAnalysis;
}

export interface SimulationOutcome {
  simulatedScore: number;
  predictedRank: number;
  isTiedRank: boolean;
  totalRanked: number;
  beatsEntities: string[];
  tiedEntities: string[];
  gapToTop1: number;
  gapToTop3: number;
  isAtLeastTop1: boolean;
  isAtLeastTop3: boolean;
}

export interface QuotaTelemetry {
  dailyLimit: number | null;
  dailyRemaining: number | null;
  monthlyLimit: number | null;
  monthlyRemaining: number | null;
  rateLimitRemaining: number | null;
  isSundayGuard: boolean;
  cacheHit: boolean;
  cacheHitCount?: number;
  totalSubRequests?: number;
  staleAt: string | null;
}

export interface MethodologyInfo {
  currentVersion: string | null;
  effectiveFrom: string | null;
  nextVersion: string | null;
  nextEffectiveFrom: string | null;
}

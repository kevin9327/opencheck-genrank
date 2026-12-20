# 여기에 열어도 될까? (OpenCheck)

권리금과 임대차 계약서에 도장을 찍기 전 후보 동네 두 곳을 두고 고민하는 예비 창업자가, 기존 가게들이 AI 추천을 얼마나 오래·강하게 독점하고 있는지와 진입에 필요한 출처 채널을 3분 만에 비교하는 상권 진입장벽 판독기입니다.

> **출처: GenRank.com** (한국어 지역 지수 · API v2)

---

## 해결하는 문제와 기대 효과

- **기존 방식**: 예비 창업자는 지도 별점이나 블로그 후기를 감으로 훑어보거나 AI 한 곳에만 물어본 뒤 수천만 원대 임대차·권리금 계약을 결정합니다. 어떤 동네가 터줏대감에게 이미 수주째 AI 추천을 잠식당했는지, 반대로 AI별 의견이 갈리고 상위권이 자주 교체되는 빈자리가 어디인지 비교하기 어렵습니다.
- **OpenCheck의 접근**: 후보 상권 A와 B를 나란히 올리면 GenRank.com 실측 API **11개 엔드포인트**를 교차 분석해 **① 검색 수요 × 고착도 2축 포지셔닝 사분면(`고수요·고분산 격전지` vs `저수요·고착 주의` 등) · ② DOJ/FTC 기준 HHI·유효 경쟁수(ENP)·다주차(최대 12주) Top-5 궤적 · ③ AI별 인용 출처 의존도 히트맵(`responses/answers`, `전국 평균 대비 %p` 편차, `genrank.com` 자체 인용 필터링) · ④ 업종별 컴플라이언스 안전 플레이북(의료기관 `의료법 제56조` 경고 포함) · ⑤ 내 가게·양도양수 매물 검색 및 AI별 4주 빈틈 채널 부검 드로어 · ⑥ 동점(`공동 N위`) 반영 1주 진입 시뮬레이터**를 한 장의 판정서로 보여줍니다.

---

## GenRank.com API v2 활용 구조 (11개 엔드포인트)

모든 호출은 **Next.js 서버 Route Handler**(`/api/genrank/*`)에서만 실행하며, API 키는 서버 환경변수(`GENRANK_API_KEY`)에만 둡니다.

| 서버 엔드포인트 | 호출하는 GenRank.com API v2 | 용도 |
|---|---|---|
| `GET /api/genrank/catalog` | `/regions?language=ko` | 실측 완료 지역 목록·상위 행정구역(`parent_id`) |
| 〃 | `/categories?language=ko&limit=1000` | 지역 실측 업종 한글·영문 매핑 |
| 〃 | `/runs?language=ko&scope=regional&weeks=4` | 최신 측정 주(`week_start`)·완료 문항 수 |
| 〃 | `/methodology?language=ko` | 현행·차기 방법론 버전(`current` / `next`) 안내 |
| `GET /api/genrank/compare` | `/questions/{leaf}--{region}/results` (A·B) | 활성 AI별 원문·순위·가중치·4주 집계(`cells_4w`)·인용 URL |
| 〃 | `/questions/{leaf}--{region}/history?weeks=12` (A·B) | 최대 12주 시계열 1위 연속 유지 주·Top-5 교체율·신규 진입 추적 |
| 〃 | `/categories/{leaf}/citations?language=ko&limit=8&urls=2` | AI별 출처 유형 의존도 히트맵(`by_model.responses / answers`) 및 전국 벤치마크 도메인 |
| 〃 | `/categories/{leaf}/questions?language=ko&region_id={id}` (A·B) | 검색 수요 신호(`naver_pc`, `naver_mobile`, `google`) 및 게시 게이트(`gate.published`) 확인 |
| 〃 | `/sources?language=ko&scope=regional` | 전국 지역 지수 평균 대비 업종별 인용률 편차(`전국 대비 %p`) 계산 |
| `GET /api/genrank/search` | `/entities/search?q={query}&language=ko` | 내 가게·양도양수 매물 지연 검색(초기 로딩 API 0회) |
| `GET /api/genrank/entity` | `/entities/{id}/overview?language=ko[&region_id={id}]` | 가게 행·검색 결과 클릭 시 지연 로딩: 프랜차이즈 모회사(`parent`)·AI별 빈틈 채널·인용 출처 부검 |

### 핵심 산출 지표 및 투명한 수식

- **표준 HHI (`0~10,000`) & 유효 경쟁수(ENP)**: 4주 가중 언급 점유율로 DOJ/FTC 기준(`분산 <1,500`, `보통 집중 1,500~2,500`, `고집중 ≥2,500`)과 체감 경쟁사 수(`ENP = 1 / Σs_i²`)를 산출합니다.
- **기존 강자 고착도 (`0~100`)**: `0.40 × CR3정규화(50%=100) + 0.35 × 1위 4주 언급률 + 0.25 × 1위 연속 유지율`.
- **AI 추천 틈새 점수 (`0~100`)**: `0.50 × (100 - 고착도) + 0.35 × AI 분열도 + 0.15 × 변동성(다주차 교체율·1위 비연속률 또는 출처 개방도)`.
  - `65점 이상`: 틈새 뚜렷 · `50~64점`: 선별 진입 · `35~49점`: 경쟁 치열 · `35점 미만`: 고착 철옹성.
- **출처 비중 정확도**: 링크 개수 합산 대신 GenRank 공식 명세(`responses / answers`)를 따라 **답변 기준 Distinct 인용률**로 계산합니다. `other`·`media`·`reference`·`public`은 창업자 직접 공략 가능 채널 비중에서 제외하며, 전국 대표 도메인 목록에서 자체 도메인(`genrank.com`)을 필터링하고 퓨니코드 한글 도메인을 디코딩해 표시합니다.
- **1주 진입 시뮬레이터**: GenRank 방법론 감쇠 공식 `S(r, m) = [1 / (1 + log10(r))] × w_m`에 지역 원시 가중치(`rawWeight`)를 그대로 적용하고, 동점 시 `공동 N위`를 정확히 판정합니다.

### 한계 및 정직한 범위 안내

- 본 지표는 **AI 추천 데이터 기반의 상대 틈새 지표**이며, 임대료·권리금·유동인구·실제 매출은 별도 현장 실사가 필요합니다.
- 두 지역의 측정 주차·방법론 버전·질문 상태(`retired`)·게시 게이트 미달 여부가 다르면 상단에 **데이터 편차 경고 배너**를 표시합니다.
- 의료기관(치과·피부과·한의원 등) 업종에는 **의료법 제56조** 유의 안내와 전용 정보성 플레이북을 적용합니다.

### 캐싱·쿼터·오류 대응

- **진정한 LRU 캐시 + ETag (`304 Not Modified`)**: `Map` 접근 순서 갱신 기반 LRU(300개 상한)와 조건부 재검증으로 불필요한 호출을 줄입니다.
- **In-flight 요청 합치기(Coalescing)**: 동일 경로 동시 요청을 단일 업스트림 호출로 병합합니다.
- **엔트리별 쿼터 병합(`mergeTelemetry`)**: 전역 가변 상태 레이스 없이 분당(`rateLimitRemaining`)·일간·월간 잔여 쿼터를 집계합니다.
- **CDN 캐싱 및 주차 롤오버 안전장치**: `/api/genrank/catalog` (`s-maxage=3600`), `/compare`·`/entity` (`s-maxage=86400, stale-while-revalidate=604800`, `&w={week_start}` 캐시 키 연동). 상권 `⇄` 전환은 클라이언트에서 즉시(0 API 호출) 처리하며, 일요일 KST 한도 축소 시 TTL을 자동 연장하고 `429`/`503` 시 캐시 폴백·부분 경고 배너·`Retry-After` 카운트다운을 안내합니다.

---

## 로컬 실행 및 검증

```bash
git clone <repository-url>
cd opencheck
npm install
cp .env.example .env.local
# .env.local 파일에 GENRANK_API_KEY=grk_... 입력 (https://www.genrank.com/api-key)
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다.

```bash
npm run typecheck   # TypeScript 엄격 타입 검사
npm test            # Vitest 분석·플레이북·LRU·병합 단위 테스트
npm run build       # 프로덕션 빌드 검증
```

---

## 프로젝트 구조

```text
src/
├─ app/
│  ├─ api/genrank/
│  │  ├─ catalog/route.ts      # 지역·업종·실측 실행·방법론 버전 프록시
│  │  ├─ compare/route.ts      # A vs B 비교·다주차 시계열·AI 출처 매트릭스·전국 평균 대비 Δ·수요 신호
│  │  ├─ search/route.ts       # 내 가게·양도양수 매물 지연 검색 프록시
│  │  └─ entity/route.ts       # 가게 행·검색 결과 클릭 시 지연 로딩 부검 프록시
│  ├─ globals.css              # 에디토리얼 레이아웃 + 인쇄(@media print)
│  ├─ layout.tsx
│  └─ page.tsx
├─ components/
│  ├─ OpenCheckApp.tsx         # 메인 상권 비교 판정서 오케스트레이터 (0-API swap, 시·도 optgroup)
│  ├─ MarketQuadrant.tsx       # 검색 수요 × 고착도 2축 포지셔닝 SVG 사분면 (40/50 기준 일치)
│  ├─ StoreSearchPanel.tsx     # 내 가게·양도양수 매물 지연 검색 패널
│  ├─ MetricCompareBar.tsx     # 낮을수록 유리한 지표 비교 막대
│  ├─ IncumbentTable.tsx       # 클릭형 기존 강자 표 (4주 순위·신규진입·HHI/ENP)
│  ├─ HistoryBumpChart.tsx     # 다주차 Top-5 순위 궤적 순수 SVG 범프 차트
│  ├─ CitationMatrix.tsx       # AI별 출처 의존도 히트맵·업종별 플레이북·의료법 경고
│  ├─ EntityAutopsyDrawer.tsx  # 프랜차이즈/다지역/동시언급 상세 부검 드로어
│  ├─ AiJuryPanel.tsx          # 활성 AI 원문·인용 출처 대조 패널
│  └─ EntrySimulator.tsx       # 동점 처리 포함 1주 진입 시뮬레이터
└─ lib/
   ├─ types.ts                 # GenRank API v2 + 도메인 분석 타입
   ├─ playbooks.ts             # 업종별(의료·외식·뷰티/피트니스·일반) 플레이북·컴플라이언스
   ├─ genrank-client.ts        # 서버 전용 클라이언트 (true LRU·Coalescing·ETag·일요일 가드)
   ├─ analytics.ts             # HHI/ENP·AI 분열도·시계열·출처 매트릭스·시뮬레이션 엔진
   └─ __tests__/
      ├─ analytics.test.ts
      └─ genrank-client.test.ts
```

## AI 도구 사용 명시

- 아키텍처 점검, TypeScript/React 구현 보조, 단위 테스트 작성에 AI 코딩 도구(Google Antigravity / Gemini)를 활용했습니다.
- 모든 상권 수치·순위·시계열·인용 출처는 **GenRank.com API v2** 실측 응답에서 직접 불러오며, 출처 표기(`출처: GenRank.com`)와 API 이용 약관을 준수합니다.

# 여기에 열어도 될까? (OpenCheck)

권리금과 임대차 계약서에 도장을 찍기 전 후보 동네 두 곳을 두고 고민하는 예비 창업자가, 기존 가게들이 6개 AI 추천을 얼마나 독점하고 있는지와 신규 진입에 필요한 출처 채널을 3분 만에 비교·판단하는 AI 상권 진입장벽 판독기입니다.

> **출처: GenRank.com** (한국어 지역 지수 · API v2)

---

## 해결하는 문제와 기대 효과

- **기존 방식**: 예비 창업자는 네이버 지도 별점이나 블로그 후기를 감으로 훑어보거나, ChatGPT 한 곳에만 물어본 뒤 수천만 원대 권리금·임대차 계약을 결정합니다. 어떤 동네가 기존 터줏대감에게 이미 AI 추천을 장악당했는지, 반대로 6개 AI 의견이 갈려 신규 가게가 파고들 빈자리가 어디인지는 손으로 계산할 수 없습니다.
- **OpenCheck로 달라지는 점**: 후보 상권 A와 B를 나란히 올리면 GenRank.com의 75개 지역·6개 AI 실측 데이터와 인용 출처 URL을 즉시 교차 계산해 **① AI 상권 독점도(HHI) · ② 6개 AI 의견 분열도 · ③ 창업자 공략 가능 출처 비중 · ④ 개업 첫 30일 마케팅 채널 우선순위 · ⑤ 개업 90일 AI 진입 시뮬레이터**를 한 장의 판정서로 제공합니다.

---

## GenRank.com API v2 활용 구조

모든 호출은 브라우저 CORS 제한과 API 키 보호를 위해 **Next.js 서버 Route Handler**(`/api/genrank/*`)에서만 실행하며, API 키는 서버 환경변수(`GENRANK_API_KEY`)에만 둡니다.

| 서버 엔드포인트 | 호출하는 GenRank.com API v2 | 용도 |
|---|---|---|
| `GET /api/genrank/catalog` | `/regions?language=ko`, `/categories?language=ko`, `/runs?language=ko&scope=regional` | 75개 지역 × 실측 업종 매핑 및 최신 측정 주(`week_start`) 확인 |
| `GET /api/genrank/compare` | `/questions/{leaf}--{regionA}/results`, `/questions/{leaf}--{regionB}/results`, `/categories/{leaf}/citations` | 후보 상권 A·B 6개 AI 원문·4주 집계(`cells_4w`)·인용 출처(`citations`) 비교 판정 |

### 자체 산출 지표 (데이터 없이는 계산 불가)
1. **AI 상권 독점도 (HHI, 0~100)**: 4주 가중 언급 점유율 기반 허핀달-허쉬만 집중도와 상위 3곳 점유율.
2. **6개 AI 의견 분열도 (0~100)**: 6개 AI 모델(`네이버 AI 브리핑·ChatGPT·Claude·구글 AI 개요·Gemini·네이버 AI탭`) 간 1위 불일치율과 추천 집합 비겹침(1 − 평균 Jaccard).
3. **인용 출처 장벽 & 개업 첫 30일 배분**: 9개 출처 유형(`directory`, `portal`, `social`, `community` 등) 비중과 실제 인용 URL 도메인을 분석해 초기 마케팅 채널 우선순위 산출.
4. **개업 90일 진입 시뮬레이터**: GenRank.com 방법론 v7.2의 로그 감쇠 수식 `S(r, m) = [1 / (1 + log10(r))] × w_m`을 지역 패널 가중치로 정확히 구현해 목표 순위별 예측 진입 순위를 실시간 대조.

### 캐싱·쿼터·오류 대응
- **ETag / `If-None-Match` (`304 Not Modified`)**: 서버 메모리 LRU 캐시에서 변경 없는 주간 데이터를 재사용해 API 호출을 최소화합니다.
- **일요일(KST) 쿼터 보호 모드**: 일요일 한도 축소(100건/일)를 자동 감지해 캐시 TTL을 연장하고, `429 RATE_LIMITED / QUOTA_EXCEEDED`·`503 UNAVAILABLE` 시 보유 캐시 폴백 또는 권장 재시도 시간(`Retry-After`)을 안내합니다.

---

## 로컬 실행 방법

```bash
git clone <repository-url>
cd opencheck
npm install
cp .env.example .env.local
# .env.local 파일에 GENRANK_API_KEY=grk_... 입력 (https://www.genrank.com/api-key 발급)
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다.

### 검증 명령어

```bash
npm run typecheck   # TypeScript 엄격 타입 검사
npm test            # Vitest 핵심 분석·시뮬레이터 단위 테스트
npm run build       # 프로덕션 빌드 검증
```

---

## 프로젝트 구조

```text
src/
├─ app/
│  ├─ api/genrank/
│  │  ├─ catalog/route.ts    # 지역·업종 카탈로그 + /runs 상태 프록시
│  │  └─ compare/route.ts    # 후보 상권 A vs B 실측 비교 엔진 API
│  ├─ globals.css            # 에디토리얼 스타일 + A4 인쇄(@media print)
│  ├─ layout.tsx
│  └─ page.tsx
├─ components/
│  ├─ OpenCheckApp.tsx       # 메인 상권 비교 판정서 UI
│  ├─ AiJuryPanel.tsx        # 6개 AI 배심원 원문·인용 출처 대조 패널
│  └─ EntrySimulator.tsx     # v7.2 공식 기반 개업 90일 진입 시뮬레이터
└─ lib/
   ├─ types.ts               # GenRank API v2.11.1 + 분석 도메인 타입
   ├─ genrank-client.ts      # 서버 전용 API 클라이언트 (ETag·일요일 쿼터 가드)
   ├─ analytics.ts           # HHI·AI 분열도·출처 장벽·v7.2 시뮬레이션 수식
   └─ __tests__/analytics.test.ts
```

## AI 도구 사용 명시

- 기획 구조 검토, TypeScript/React 구현 보조, 단위 테스트 작성에 AI 코딩 도구(Google Antigravity / Gemini)를 활용했습니다.
- 모든 상권 데이터·순위·인용 출처는 **GenRank.com API v2** 실측 응답에서 직접 불러오며, 출처 표기(`출처: GenRank.com`)와 API 이용 약관을 준수합니다.

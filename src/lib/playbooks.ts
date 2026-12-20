import type { PlaybookDomain, SourceType } from "./types";

export interface SourceMeta {
  labelKo: string;
  /** True only for channels a local founder can directly build/maintain without editorial gatekeepers */
  accessible: boolean;
  actionHint: string;
}

export const SOURCE_LABELS_KO: Record<SourceType, { labelKo: string; accessible: boolean }> = {
  directory: { labelKo: "지도·플레이스", accessible: true },
  portal: { labelKo: "포털 블로그·카페", accessible: true },
  social: { labelKo: "SNS·유튜브", accessible: true },
  community: { labelKo: "지역 커뮤니티", accessible: true },
  shopping: { labelKo: "예약·커머스", accessible: true },
  media: { labelKo: "언론·매거진", accessible: false },
  reference: { labelKo: "백과·지식 DB", accessible: false },
  public: { labelKo: "공공·지자체", accessible: false },
  other: { labelKo: "자사 웹·기타", accessible: false },
};

const ACTION_HINTS: Record<PlaybookDomain, Record<SourceType, string>> = {
  medical: {
    directory: "네이버 플레이스·카카오맵 진료과목, 진료시간, 전문의 약력, 위치·주차 정보 정확화",
    portal: "의료법 심의 기준을 지킨 병원 공식 블로그 정보성 질환·치료 안내 칼럼 작성",
    social: "유튜브·인스타에 전문의 Q&A·원내 장비·진료 철학 등 사실 기반 콘텐츠 게시",
    community: "지역 정보 채널에 야간·주말 진료, 응급 안내 등 객관적 이용 정보 제공",
    shopping: "네이버 예약·굿닥·모두닥 진료 항목 설명 및 비급여 가격표 투명 고지",
    media: "건강·의료 전문 매체 칼럼 기고 및 객관적 의학 정보 보도자료 제공",
    reference: "병원 공식 사이트에 FAQ·진료과별 구조화 데이터(Schema.org MedicalClinic) 반영",
    public: "건강보험심사평가원·지자체 의료기관 정보 및 인증 내역 최신화",
    other: "공식 홈페이지에 비급여 항목·의료진 이력·오시는 길을 HTML 텍스트로 명확히 기재",
  },
  fnb: {
    directory: "네이버 플레이스·카카오맵 대표 메뉴 사진, 영업시간, 주차, 실제 방문자 영수증 리뷰 관리",
    portal: "동네 키워드를 포함한 네이버 블로그 후기·지역 카페 입소문이 자연스럽게 쌓이도록 시그니처 경험 설계",
    social: "인스타그램 릴스·유튜브 쇼츠에 대표 메뉴·공간 분위기·지역명 해시태그 노출",
    community: "당근 동네생활·로컬 커뮤니티에 개업 안내·계절 신메뉴 소식 공유",
    shopping: "네이버 예약·캐치테이블·배달앱 메뉴 설명과 운영 정보 일치화",
    media: "지역 푸드 매체·로컬 큐레이션 계정에 매장 스토리 제보",
    reference: "공식 브랜드 페이지에 메뉴·원산지·알레르기·FAQ 텍스트 정리",
    public: "지자체 모범음식점·착한가격업소 등 공공 인증 등재 검토",
    other: "공식 홈페이지·소개 페이지에 메뉴판·브레이크타임·주차·예약 링크 명시",
  },
  beauty_fitness: {
    directory: "네이버 플레이스·카카오맵 시술/수업 가격표, 강사·디자이너 이력, 전후 사진 및 실제 후기 관리",
    portal: "지역명+시술/종목 키워드 블로그 정보글 및 이용 팁 콘텐츠 축적",
    social: "인스타 릴스·쇼츠에 스타일링/운동 루틴 짧은 영상과 위치 태그 게시",
    community: "당근 동네생활·아파트 커뮤니티에 무료 체험/상담 일정 안내",
    shopping: "네이버 예약·카카오헤어샵 등 예약 플랫폼 가격·취소 규정 투명 공개",
    media: "지역 라이프스타일 매거진·커뮤니티 큐레이션 제보",
    reference: "공식 사이트에 프로그램 커리큘럼·FAQ·자격증 정보 구조화",
    public: "지자체 체육·위생 모범업소 정보 최신화",
    other: "공식 페이지에 1:1/그룹 구성, 환불 규정, 주차·샤워시설 등 텍스트 명시",
  },
  general: {
    directory: "네이버 플레이스·카카오맵 기본 정보(영업시간·위치·연락처·사진)와 실제 이용 후기 확보",
    portal: "지역명+서비스명 키워드로 공식 블로그 안내글과 신뢰도 있는 후기 축적",
    social: "인스타그램·유튜브에 서비스 특징과 현장 사진/짧은 영상 게시",
    community: "당근 동네생활·지역 커뮤니티에 개업 소식과 자주 묻는 질문 공유",
    shopping: "네이버 예약 등 주요 예약·문의 채널 정보와 가격 범위 명시",
    media: "지역 매체·업계 뉴스레터 보도자료 및 서비스 소개 제보",
    reference: "공식 소개 페이지에 FAQ·서비스 범위·Schema.org 구조화 데이터 반영",
    public: "공공기관 등록 정보·협회 인증 내역 최신화",
    other: "공식 홈페이지에 서비스 설명·요금 기준·상담 절차를 HTML 텍스트로 기재",
  },
};

const COMPLIANCE_NOTES: Partial<Record<PlaybookDomain, string>> = {
  medical:
    "의료기관(치과·피부과·한의원 등)은 의료법 제56조에 따라 대가성 블로그 체험단·치료 경험담 유도·전후 비교 과장·할인 유인 광고가 제한됩니다. 공식 채널은 객관적 진료 정보 위주로 운영하고 대한의사협회·대한치과의사협회 의료광고 심의 기준을 확인하세요.",
};

export function detectPlaybookDomain(leafKey: string, leafNameKo: string): PlaybookDomain {
  const s = `${leafKey} ${leafNameKo}`.toLowerCase();
  if (
    /health|medical|dental|dermat|clinic|hospital|oriental|orthoped|obgyn|ophthalm|ent\b|pediatr|psychiatr|치과|피부과|한의원|병원|의원|안과|산부인과|정형외과|이비인후과|소아과|내과|약국/.test(
      s
    )
  ) {
    return "medical";
  }
  if (
    /cafe|coffee|dining|restaurant|bakery|food|bar|pub|chicken|pizza|noodle|카페|베이커리|식당|음식|맛집|치킨|피자|술집|이자카야|디저트|빵집/.test(
      s
    )
  ) {
    return "fnb";
  }
  if (
    /beauty|hair|salon|spa|massage|nail|pilates|yoga|gym|fitness|pt\b|미용|헤어|스파|마사지|네일|필라테스|요가|헬스|피트니스/.test(
      s
    )
  ) {
    return "beauty_fitness";
  }
  return "general";
}

export function getSourceMeta(type: SourceType, domain: PlaybookDomain): SourceMeta {
  const base = SOURCE_LABELS_KO[type];
  return {
    labelKo: base.labelKo,
    accessible: base.accessible,
    actionHint: ACTION_HINTS[domain][type],
  };
}

export function getComplianceNote(domain: PlaybookDomain): string | null {
  return COMPLIANCE_NOTES[domain] ?? null;
}

export function getPlaybookDomainLabel(domain: PlaybookDomain): string {
  switch (domain) {
    case "medical":
      return "의료·병원 (의료법 유의)";
    case "fnb":
      return "외식·카페";
    case "beauty_fitness":
      return "뷰티·피트니스";
    default:
      return "일반 지역 업종";
  }
}

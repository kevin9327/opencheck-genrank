import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "여기에 열어도 될까? (OpenCheck) — 예비 창업자 AI 상권 진입장벽 판독기",
  description:
    "권리금 계약 전 후보 동네 두 곳의 AI 추천 고착도(HHI·CR3·다주간 궤적), 검색 수요, AI 의견 분열도, 업종별 법령 안전 출처 공략을 GenRank.com 데이터로 비교합니다.",
  openGraph: {
    title: "여기에 열어도 될까? (OpenCheck)",
    description:
      "후보 동네 두 곳을 3분 만에 비교하는 AI 상권 진입장벽 판독기 · 출처: GenRank.com",
    type: "website",
    locale: "ko_KR",
    siteName: "OpenCheck",
  },
  twitter: {
    card: "summary",
    title: "여기에 열어도 될까? (OpenCheck)",
    description:
      "권리금 계약 전 AI 추천 고착도·검색 수요·출처 공략을 비교하는 상권 판독기",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-screen antialiased selection:bg-stone-200 selection:text-stone-900">
        {children}
      </body>
    </html>
  );
}

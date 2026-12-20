import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "여기에 열어도 될까? (OpenCheck) — 예비 창업자 AI 상권 진입장벽 판독기",
  description:
    "권리금 계약 전 후보 동네 두 곳의 6개 AI 추천 독점도(HHI), AI 의견 분열도, 실제 인용 출처 장벽을 GenRank.com 데이터로 비교하는 상권 진입장벽 판독기",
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

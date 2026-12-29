import type { Metadata, Viewport } from "next";
import "./globals.css";

const appName = process.env.NEXT_PUBLIC_APP_NAME || "CELESTIA WINGS";

export const metadata: Metadata = {
  title: `${appName} — 天界オープンワールド・アクションRPG`,
  description:
    "雲海の上に浮かぶ白亜と黄金の天界を天使として自由に翔け、30種の天使能力から初期3つを選んで物語と戦闘で覚醒していくクロスプラットフォーム（PS5 DualSense / PC / スマホ対応）3DオープンワールドWebゲーム。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#3878c8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full overflow-hidden bg-[#1e4478] text-[#17253a] select-none">
        {children}
      </body>
    </html>
  );
}

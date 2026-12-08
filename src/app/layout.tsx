import { GoogleAnalytics } from "@next/third-parties/google";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import AccountButton from "@/components/AccountButton";
import Credits from "@/components/Credits";
import NavLinks from "@/components/NavLinks";
import NavProgress from "@/components/NavProgress";
import SearchBox from "@/components/SearchBox";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

/** Google Analytics 4 (measurement IDs are public). Only in production builds, so local testing does not count as visits. */
const GA_ID = process.env.NEXT_PUBLIC_GA_ID ?? "G-6CGE9FNN1M";

const DESCRIPTION = "Giá, biểu đồ, chỉ số và nhận định mua/bán từng mã cổ phiếu HOSE, HNX, UPCoM; bảng bắt đáy cổ phiếu uy tín, tin tức chứng khoán và nhận định YouTuber cập nhật mỗi ngày.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} — Nhận định & bắt đáy cổ phiếu Việt Nam mỗi ngày`, template: `%s — ${SITE_NAME}` },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["chứng khoán", "cổ phiếu", "nhận định cổ phiếu", "bắt đáy cổ phiếu", "cổ phiếu nên mua", "VN-Index", "phân tích kỹ thuật", "HOSE", "HNX", "UPCoM"],
  openGraph: { type: "website", siteName: SITE_NAME, locale: "vi_VN", title: SITE_NAME, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen font-sans antialiased">
        <Suspense fallback={null}><NavProgress /></Suspense>
        <header className="z-30 border-b border-line bg-bg/90 backdrop-blur sm:sticky sm:top-0">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2.5 px-4 py-2.5 sm:py-3">
            <Link href="/" aria-label="Chungkhoan247 - Trang chủ" className="flex shrink-0 items-center">
              <Image src="/logo.webp" alt="Chungkhoan247" width={569} height={120} priority className="-my-1 h-10 w-auto" />
            </Link>
            <span className="hidden h-6 w-px bg-line sm:block" aria-hidden />
            <NavLinks />
            <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
              <div className="min-w-0 flex-1 sm:w-80"><SearchBox /></div>
              <AccountButton />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs leading-relaxed text-mute">
          <div className="rounded-lg border border-ref/30 bg-ref/5 px-4 py-3 text-ref/90">
            Công cụ tham khảo dựa trên luật chấm điểm tự động, không phải khuyến nghị đầu tư. Dữ liệu lấy từ API công khai của
            VNDirect, có thể trễ hoặc sai lệch. Bạn tự chịu trách nhiệm với quyết định giao dịch của mình.
          </div>
          <p className="mt-3">Biểu đồ: <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noopener noreferrer" className="hover:text-accent">TradingView Lightweight Charts™</a> · Dữ liệu: VNDirect · Tin tức: CafeF, Vietstock, VnEconomy, VNDirect</p>
          <Credits />
        </footer>
      </body>
      {process.env.NODE_ENV === "production" && GA_ID && <GoogleAnalytics gaId={GA_ID} />}
    </html>
  );
}

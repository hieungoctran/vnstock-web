import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import NavProgress from "@/components/NavProgress";
import SearchBox from "@/components/SearchBox";
import "./globals.css";

export const metadata: Metadata = {
  title: "VN Stock Lens — Tổng hợp & nhận định cổ phiếu Việt Nam",
  description: "Thông tin từng mã cổ phiếu HOSE/HNX/UPCoM và nhận định BUY/SELL ngắn hạn, dài hạn theo luật.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen font-sans antialiased">
        <Suspense fallback={null}><NavProgress /></Suspense>
        <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-accent/15 text-accent">◆</span>
              VN Stock Lens
            </Link>
            <nav className="flex gap-4 text-sm text-mute">
              <Link href="/" className="hover:text-ink">Thị trường</Link>
              <Link href="/bo-loc" className="hover:text-ink">Bộ lọc</Link>
              <Link href="/phai-sinh" className="hover:text-ink">Phái sinh</Link>
              <Link href="/tin-tuc" className="hover:text-ink">Tin tức</Link>
            </nav>
            <div className="ml-auto w-full max-w-sm"><SearchBox /></div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs leading-relaxed text-mute">
          <div className="rounded-lg border border-ref/30 bg-ref/5 px-4 py-3 text-ref/90">
            Công cụ tham khảo dựa trên luật chấm điểm tự động, không phải khuyến nghị đầu tư. Dữ liệu lấy từ API công khai của
            VNDirect, có thể trễ hoặc sai lệch. Bạn tự chịu trách nhiệm với quyết định giao dịch của mình.
          </div>
          <p className="mt-3">Biểu đồ: <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noopener noreferrer" className="hover:text-accent">TradingView Lightweight Charts™</a> · Dữ liệu: VNDirect · Tin tức: CafeF, Vietstock, VnEconomy, VNDirect</p>
        </footer>
      </body>
    </html>
  );
}

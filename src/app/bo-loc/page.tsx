import type { Metadata } from "next";
import Screener from "@/components/Screener";

export const metadata: Metadata = { title: "Bộ lọc cổ phiếu", alternates: { canonical: "/bo-loc" }, description: "Lọc cổ phiếu HOSE, HNX, UPCoM theo vùng giá đáy/đỉnh, điểm ngắn hạn, dài hạn, P/E, P/B, ROE và thanh khoản. Tìm cổ phiếu nên mua hôm nay." };

export default function ScreenerPage() {
  return <Screener />;
}

import type { Metadata } from "next";
import CommodityDesk from "@/components/CommodityDesk";
import { getAnalysis, getDesk } from "@/lib/commodities";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Giá vàng, Bitcoin, dầu hôm nay",
  alternates: { canonical: "/hang-hoa" }, description: "Giá vàng, Bitcoin, dầu thô hôm nay: tin tức, sự kiện ảnh hưởng và nhận định bán khi giá hồi lên, cập nhật mỗi ngày." };

export default async function CommoditiesPage() {
  const desk = await getDesk().catch(() => null);
  return <CommodityDesk initialDesk={desk} initialAnalysis={getAnalysis()} />;
}

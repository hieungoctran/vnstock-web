import type { Metadata } from "next";
import CommodityDesk from "@/components/CommodityDesk";
import { getAnalysis, getDesk } from "@/lib/commodities";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Vàng · Bitcoin · Dầu — Chungkhoan247",
  description: "Tin tức và phân tích hằng ngày cho vàng, bitcoin, dầu thô: chờ nhịp hồi để canh SELL.",
};

export default async function CommoditiesPage() {
  const desk = await getDesk().catch(() => null);
  return <CommodityDesk initialDesk={desk} initialAnalysis={getAnalysis()} />;
}

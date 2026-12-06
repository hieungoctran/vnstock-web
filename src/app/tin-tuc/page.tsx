import type { Metadata } from "next";
import NewsFeed from "@/components/NewsFeed";
import { Panel } from "@/components/ui";
import { getMarketNews } from "@/lib/news";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tin tức chứng khoán", alternates: { canonical: "/tin-tuc" }, description: "Tin tức chứng khoán Việt Nam mới nhất trong ngày: thị trường, doanh nghiệp, vĩ mô, tổng hợp từ CafeF, Vietstock, VnEconomy, VNDirect, kèm mã cổ phiếu liên quan." };

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { items, fetchedAt } = await getMarketNews();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Tin tức chứng khoán</h1>
        <p className="text-sm text-mute">
          Tổng hợp từ CafeF, Vietstock, VnEconomy và VNDirect (tin, báo cáo, công bố thông tin), tự cập nhật mỗi 60 giây.
        </p>
      </div>
      <Panel>
        <NewsFeed key={q} initial={items} initialFetchedAt={fetchedAt} mode="full" initialQuery={q.slice(0, 80)} />
      </Panel>
    </div>
  );
}

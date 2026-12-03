import { getMarketNews } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET() {
  const { items, fetchedAt, failed } = await getMarketNews();
  return Response.json({ items, fetchedAt, failed }, { headers: { "Cache-Control": "no-store" } });
}

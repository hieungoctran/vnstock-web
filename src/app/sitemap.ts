// sitemap.xml: section pages, every Vietnamese stock page, the S&P 500 pages and the latest news.
import type { MetadataRoute } from "next";
import { getMarketNews } from "@/lib/news";
import { getStockList } from "@/lib/providers";
import { SITE_URL } from "@/lib/site";
import { US_STOCKS } from "@/lib/us";

// built per request (the stock list and news are cached), not at build time
export const dynamic = "force-dynamic";

type Freq = MetadataRoute.Sitemap[number]["changeFrequency"];
const SECTIONS: [string, Freq, number][] = [
  ["/", "daily", 1], ["/bo-loc", "daily", 0.8], ["/tin-tuc", "hourly", 0.8], ["/youtuber", "daily", 0.7],
  ["/phai-sinh", "daily", 0.6], ["/hang-hoa", "daily", 0.6], ["/hang-hoa/lich-su-kien", "weekly", 0.4],
  ["/us", "daily", 0.6], ["/us/bo-loc", "daily", 0.5], ["/us/lich-bao-cao", "weekly", 0.4],
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const [stocks, news] = await Promise.all([
    getStockList().catch(() => []),
    getMarketNews().then((n) => n.items).catch(() => []),
  ]);
  return [
    ...SECTIONS.map(([p, changeFrequency, priority]) => ({ url: `${SITE_URL}${p}`, lastModified: now, changeFrequency, priority })),
    // big companies first: some crawlers read only the start of a long sitemap
    ...[...stocks].sort((a, b) => Number(b.indexCode === "VN30") - Number(a.indexCode === "VN30") || (a.floor === "HOSE" ? 0 : 1) - (b.floor === "HOSE" ? 0 : 1))
      .map((s) => ({ url: `${SITE_URL}/co-phieu/${s.code}`, lastModified: now, changeFrequency: "daily" as Freq, priority: s.indexCode === "VN30" ? 0.9 : s.floor === "HOSE" ? 0.7 : 0.5 })),
    ...US_STOCKS.map((s) => ({ url: `${SITE_URL}/us/${s.code}`, lastModified: now, changeFrequency: "daily" as Freq, priority: 0.4 })),
    ...news.map((n) => ({ url: `${SITE_URL}/tin-tuc/${n.id}`, lastModified: new Date(n.publishedAt), changeFrequency: "weekly" as Freq, priority: 0.5 })),
  ];
}

// US market headlines (CNBC, MarketWatch, Investing.com) and per-ticker headlines (Yahoo Finance), from public RSS.
import { cached } from "../cache";
import { parseFeed } from "../commodities/fetch";
import { getTickerNews } from "./yahoo";

export interface UsNews { title: string; link: string; ts: number; source: string; desc: string }
type FeedArg = Parameters<typeof parseFeed>[1];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const FEEDS = [
  { name: "CNBC Markets", url: "https://www.cnbc.com/id/20910258/device/rss/rss.html" },
  { name: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
  { name: "Investing.com", url: "https://www.investing.com/rss/news_25.rss" },
];
const feed = (name: string) => ({ name, url: "", asset: "MACRO", aggregator: false }) as unknown as FeedArg;

async function text(url: string) {
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
const clean = (items: ReturnType<typeof parseFeed>): UsNews[] => {
  const seen = new Set<string>();
  return items
    .filter((x) => { const k = x.title.toLowerCase().slice(0, 80); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.ts - a.ts)
    .map(({ title, link, ts, source, desc }) => ({ title, link, ts, source, desc }));
};

export const getUsMarketNews = () => cached("us:news:market", 15 * 60, async () => {
  const all = await Promise.allSettled(FEEDS.map(async (f) => parseFeed(await text(f.url), feed(f.name))));
  return clean(all.flatMap((r) => (r.status === "fulfilled" ? r.value : []))).slice(0, 40);
});

export const getUsTickerNews = (code: string) => cached(`us:news:${code}`, 30 * 60, async () =>
  clean(parseFeed(await getTickerNews(code), feed("Yahoo Finance"))).slice(0, 20));

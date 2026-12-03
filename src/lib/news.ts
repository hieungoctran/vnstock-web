// Market news: stock-market RSS feeds + VNDirect news/reports/disclosures, merged into one feed.
import crypto from "node:crypto";
import sanitizeHtml from "sanitize-html";
import { cached } from "./cache";
import { fetchJson, fetchText } from "./http";
import { getStockList } from "./providers";

export type NewsCategory = "thi-truong" | "nhan-dinh" | "cong-bo" | "doanh-nghiep";

export const CATEGORY_LABEL: Record<NewsCategory, string> = {
  "thi-truong": "Thị trường",
  "nhan-dinh": "Nhận định & báo cáo",
  "cong-bo": "Công bố thông tin",
  "doanh-nghiep": "Doanh nghiệp",
};

export interface MarketNews {
  id: string;
  category: NewsCategory;
  source: string;
  title: string;
  summary: string;
  image?: string;
  link: string;
  publishedAt: string; // ISO UTC
  tickers: string[];
  hasContent: boolean; // full text available in-app (VNDirect)
}

export interface NewsDetail extends MarketNews {
  html?: string;
  attachments: { name: string; url: string }[];
}

const RSS_FEEDS: { url: string; source: string; category: NewsCategory }[] = [
  { url: "https://cafef.vn/thi-truong-chung-khoan.rss", source: "CafeF", category: "thi-truong" },
  { url: "https://vietstock.vn/830/chung-khoan/co-phieu.rss", source: "Vietstock", category: "thi-truong" },
  { url: "https://vneconomy.vn/chung-khoan.rss", source: "VnEconomy", category: "thi-truong" },
  { url: "https://vietstock.vn/1636/nhan-dinh-phan-tich/nhan-dinh-thi-truong.rss", source: "Vietstock", category: "nhan-dinh" },
];

const VND_GROUPS: { q: string; size: number; category: NewsCategory }[] = [
  { q: "newsGroup:daily_report,analytic_report", size: 20, category: "nhan-dinh" },
  { q: "newsGroup:disclosure,rights_disclosure", size: 120, category: "cong-bo" },
  { q: "newsGroup:company_news", size: 30, category: "doanh-nghiep" },
];

const FEED_TTL = 120; // seconds: "live" without hammering the sources
const ITEM_TTL = 14 * 86400;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function tag(xml: string, t: string): string {
  const a = xml.indexOf(`<${t}`);
  if (a < 0) return "";
  const b = xml.indexOf(">", a) + 1;
  const c = xml.indexOf(`</${t}>`, b);
  return c < 0 ? "" : xml.slice(b, c).replace(/<!\[CDATA\[|\]\]>/g, "").trim();
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const hashId = (prefix: string, s: string) => `${prefix}-${crypto.createHash("sha1").update(s).digest("hex").slice(0, 12)}`;

// Uppercase words in headlines that are not meant as tickers.
const NOT_TICKERS = new Set(["CEO", "USD", "GDP", "ETF", "IPO", "VND", "FED", "ECB", "CPI", "FDI", "ESG", "M&A", "NHNN", "OTC", "TOP", "EPS", "ROE", "NAV", "KRX", "AI", "MSCI", "FTSE", "BOJ", "IMF", "WTO", "API", "GDP", "PMI", "VAT", "BĐS"]);

async function tickerSet(): Promise<Set<string>> {
  const list = await getStockList().catch(() => []);
  return new Set(list.map((s) => s.code));
}

function findTickers(text: string, codes: Set<string>): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![A-Za-z0-9À-ỹ])([A-Z][A-Z0-9]{2})(?![A-Za-z0-9À-ỹ])/g)) {
    if (codes.has(m[1]) && !NOT_TICKERS.has(m[1])) out.add(m[1]);
  }
  return [...out].slice(0, 6);
}

async function fetchRss(f: (typeof RSS_FEEDS)[number], codes: Set<string>): Promise<MarketNews[]> {
  const xml = await fetchText(f.url);
  return xml.split("<item>").slice(1).map((it) => {
    const title = decodeEntities(stripTags(decodeEntities(tag(it, "title"))));
    const link = decodeEntities(tag(it, "link")).replace(/^http:\/\//, "https://");
    const descRaw = decodeEntities(tag(it, "description"));
    const image = it.match(/<enclosure[^>]+url="([^"]+)"/)?.[1] ?? descRaw.match(/<img[^>]+src=['"]([^'"]+)['"]/)?.[1];
    const summary = decodeEntities(stripTags(descRaw)).slice(0, 400);
    const d = new Date(tag(it, "pubDate"));
    return {
      id: hashId("rss", link), category: f.category, source: f.source, title, summary, image, link,
      publishedAt: Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(),
      tickers: findTickers(title + " " + summary, codes), hasContent: false,
    };
  }).filter((n) => n.title && n.link);
}

interface VndRaw {
  newsId: string; newsTitle: string; newsAbstract?: string; newsDate: string; newsTime: string; newsSource?: string;
  newsUrl?: string; tagCodes?: string; thumbnailUrl?: string; newsContent?: string; attachments?: { name: string; url: string }[];
}

function fromVnd(r: VndRaw, category: NewsCategory, codes: Set<string>): MarketNews {
  const tickers = (r.tagCodes ?? "").split(",").map((s) => s.trim()).filter((c) => codes.has(c)).slice(0, 6);
  const text = stripTags(decodeEntities(r.newsAbstract || r.newsContent || ""));
  return {
    id: `vnd-${r.newsId}`, category, source: r.newsSource || "VNDirect",
    title: decodeEntities(r.newsTitle ?? "").trim(), summary: text.slice(0, 400), image: r.thumbnailUrl || undefined,
    link: r.newsUrl || `https://dstock.vndirect.com.vn/tin-tuc/${tickers[0] ?? "null"}/${r.newsId}`,
    publishedAt: new Date(`${r.newsDate}T${r.newsTime || "00:00:00"}+07:00`).toISOString(),
    tickers: tickers.length ? tickers : findTickers(r.newsTitle ?? "", codes),
    hasContent: true,
  };
}

async function fetchVnd(g: (typeof VND_GROUPS)[number], codes: Set<string>): Promise<MarketNews[]> {
  const fields = "newsId,newsTitle,newsAbstract,newsDate,newsTime,newsSource,newsUrl,tagCodes,thumbnailUrl";
  const j = await fetchJson<{ data: VndRaw[] }>(
    `https://api-finfo.vndirect.com.vn/v4/news?q=${g.q}~locale:VN&sort=newsDate:desc~newsTime:desc&size=${g.size}&fields=${fields}`,
  );
  return (j.data ?? []).map((r) => fromVnd(r, g.category, codes));
}

/** Merged feed, newest first. Each source is cached separately, so one failing source doesn't blank the page. */
export async function getMarketNews(): Promise<{ items: MarketNews[]; fetchedAt: number; failed: string[] }> {
  const codes = await tickerSet();
  const failed: string[] = [];
  const jobs = [
    ...RSS_FEEDS.map((f) => cached(`mnews:rss:${f.url}`, FEED_TTL, () => fetchRss(f, codes)).catch(() => { failed.push(`${f.source} (${CATEGORY_LABEL[f.category]})`); return [] as MarketNews[]; })),
    ...VND_GROUPS.map((g) => cached(`mnews:vnd:${g.q}`, FEED_TTL, () => fetchVnd(g, codes)).catch(() => { failed.push(`VNDirect (${CATEGORY_LABEL[g.category]})`); return [] as MarketNews[]; })),
  ];
  const all = (await Promise.all(jobs)).flat();
  const seen = new Set<string>();
  const items = all
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .filter((n) => {
      const k = n.title.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(k) || seen.has(n.link)) return false;
      seen.add(k); seen.add(n.link);
      return true;
    });
  // Remember RSS items so their detail page still works after they drop out of the feed.
  for (const n of items.filter((x) => !x.hasContent)) await cached(`mnews:item:${n.id}`, ITEM_TTL, async () => n);
  return { items, fetchedAt: Date.now(), failed };
}

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "h2", "h3", "h4", "blockquote", "table", "thead", "tbody", "tr", "td", "th", "img", "figure", "figcaption", "a", "span"],
  allowedAttributes: { a: ["href"], img: ["src", "alt"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] },
  allowedSchemes: ["https", "http"],
  transformTags: { a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }), h1: "h2" },
  exclusiveFilter: (frame) => ["header", "nav"].includes(frame.tag),
  nonTextTags: ["style", "script", "textarea", "option", "noscript", "head", "header"],
};

export async function getNewsDetail(id: string): Promise<NewsDetail | null> {
  if (id.startsWith("vnd-")) {
    const newsId = id.slice(4);
    if (!/^\d+$/.test(newsId)) return null;
    return cached<NewsDetail>(`mnews:detail:${id}`, ITEM_TTL, async () => {
      const codes = await tickerSet();
      const j = await fetchJson<{ data: (VndRaw & { newsGroup?: string })[] }>(`https://api-finfo.vndirect.com.vn/v4/news?q=newsId:${newsId}`);
      const r = j.data?.[0];
      if (!r) throw new Error("not found");
      const g = r.newsGroup ?? "";
      const category: NewsCategory = g.includes("disclosure") ? "cong-bo" : g.includes("report") ? "nhan-dinh" : "doanh-nghiep";
      const html = sanitizeHtml(r.newsContent ?? "", SANITIZE).replace(/(<br\s*\/?>\s*){3,}/g, "<br/><br/>");
      const base = fromVnd(r, category, codes);
      // Reports often tag no codes: pick up tickers mentioned in the body instead.
      if (!base.tickers.length) base.tickers = findTickers(stripTags(decodeEntities(r.newsContent ?? "")), codes);
      return {
        ...base, html: html.trim() || undefined,
        attachments: (r.attachments ?? []).filter((a) => a.url).map((a) => ({ name: a.name, url: a.url })),
      };
    }).catch(() => null);
  }
  const stored = await cached<MarketNews>(`mnews:item:${id}`, ITEM_TTL, async () => {
    const { items } = await getMarketNews();
    const hit = items.find((n) => n.id === id);
    if (!hit) throw new Error("not found");
    return hit;
  }).catch(() => null);
  return stored ? { ...stored, attachments: [] } : null;
}

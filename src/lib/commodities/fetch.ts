// Gold / bitcoin / oil desk: ~30 RSS feeds scored for price impact, plus Yahoo prices and a
// "wait for the rally, then SELL" plan per asset. Ported from market-news-sell/lib/fetcher.mjs.
import { FEEDS, TIER1, type Feed } from "./sources";
import { classify, macroScore, MACRO_BETA, scoreFor, type Asset, type Driver } from "./sentiment";

export const ASSETS: Asset[] = ["XAU", "BTC", "OIL"];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const MAX_AGE_H = 96;

/** [time (s), open, high, low, close] */
export type Candle = [number, number, number, number, number];
export type Frame = "D1" | "H4" | "H1";

export interface PriceInfo {
  sym: string; last: number; prev: number; chgPct: number;
  sma20: number; sma50: number; rsi: number; atr: number; high20: number; low20: number;
  fromHigh20Pct: number; trend: "up" | "down";
  candles: Partial<Record<Frame, Candle[]>>;
  intradayError?: string;
}
export type PriceResult = PriceInfo | { error: string };
export const hasPrice = (p: PriceResult | undefined): p is PriceInfo => !!p && !("error" in p);

export type PlanState = "SELL_ZONE" | "WAIT_RALLY" | "WATCH" | "AVOID" | "NEUTRAL" | "NO_PRICE";
export interface SellPlan {
  state: PlanState; text: string;
  zone?: [number, number]; invalidation?: number; target?: number; distToZonePct?: number;
}
export interface NewsItem { title: string; link: string; ts: number; source: string; score: number; tier1: boolean; macroOnly: boolean }
export interface AssetNews {
  bias: number; count: number; bear: number; bull: number; neutral: number;
  sourceCount: number;
  bearDrivers: { k: string; n: number }[]; bullDrivers: { k: string; n: number }[];
  news: NewsItem[]; plan: SellPlan;
}
export interface FeedStatus { name: string; ok: boolean; n?: number; err?: string }
export interface Desk {
  updated: number; tookMs: number; totalItems: number; sourceCount: number;
  feeds: FeedStatus[]; prices: Record<Asset, PriceResult>; assets: Record<Asset, AssetNews>;
}

// ---------------- RSS ----------------
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
function decode(s = "") {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9#]+);/gi, (m, e: string) => ENT[e.toLowerCase()] ?? m)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const tag = (blk: string, t: string) => blk.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i"))?.[1] ?? "";

interface RawItem { title: string; link: string; ts: number; source: string; desc: string; feedAsset: Feed["asset"] }

export function parseFeed(xml: string, feed: Feed): RawItem[] {
  const out: RawItem[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    let title = decode(tag(b, "title"));
    let link = decode(tag(b, "link"));
    if (!link) link = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    const date = decode(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    let source = feed.name;
    const srcTag = decode(tag(b, "source"));
    if (feed.aggregator) {
      if (srcTag) source = srcTag;
      const m = title.match(/^(.*) - ([^-]{2,60})$/);
      if (m) { title = m[1].trim(); if (!srcTag) source = m[2].trim(); }
    }
    const desc = feed.aggregator ? "" : decode(tag(b, "description") || tag(b, "summary")).slice(0, 400);
    const ts = Date.parse(date);
    if (!title || !Number.isFinite(ts) || !/^https?:\/\//.test(link)) continue;
    out.push({ title, link, ts, source, desc, feedAsset: feed.asset });
  }
  return out;
}

async function get(url: string, ms = 15000) {
  const r = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/rss+xml, application/xml, text/xml, application/json, */*" },
    signal: AbortSignal.timeout(ms), redirect: "follow", cache: "no-store",
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.text();
}

// ---------------- Prices & indicators ----------------
const SYMBOLS: Record<Asset, string[]> = { XAU: ["GC=F", "XAUUSD=X"], BTC: ["BTC-USD"], OIL: ["CL=F", "BZ=F"] };
interface Bar { t: number; o: number; h: number; l: number; c: number }
interface Series { sym: string; bars: Bar[]; last: number }

async function yahoo(sym: string, range = "1y", interval = "1d"): Promise<Series> {
  const j = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}`));
  const r = j.chart.result[0];
  const q = r.indicators.quote[0];
  const bars: Bar[] = (r.timestamp as number[]).map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }))
    .filter((b) => b.c != null && b.h != null && b.l != null && b.o != null);
  if (bars.length < 60) throw new Error("too few bars");
  return { sym, bars, last: r.meta.regularMarketPrice ?? bars.at(-1)!.c };
}

/** Merge hourly bars into buckets of `ms` (UTC aligned); also folds Yahoo's off-hour "live" bar. */
function bucket(h1: Bar[], ms: number): Bar[] {
  const out: Bar[] = [];
  for (const b of h1) {
    const k = Math.floor(b.t / ms) * ms;
    const cur = out.at(-1);
    if (cur && cur.t === k) { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; }
    else out.push({ ...b, t: k });
  }
  return out;
}
const pack = (bars: Bar[], n: number): Candle[] =>
  bars.slice(-n).map((b) => [Math.round(b.t / 1000), +b.o.toFixed(4), +b.h.toFixed(4), +b.l.toFixed(4), +b.c.toFixed(4)]);

async function intraday(sym: string) {
  let h1: Bar[];
  if (sym.startsWith("BTCUSDT")) {
    const j = JSON.parse(await get("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=720")) as string[][];
    h1 = j.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
  } else {
    h1 = (await yahoo(sym, "3mo", "60m")).bars;
  }
  return { H1: pack(bucket(h1, 3.6e6), 300), H4: pack(bucket(h1, 1.44e7), 300) };
}
async function binanceBTC(): Promise<Series> {
  const j = JSON.parse(await get("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=180")) as string[][];
  const bars = j.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
  return { sym: "BTCUSDT (Binance)", bars, last: bars.at(-1)!.c };
}

export function indicators({ sym, bars, last }: Series): PriceInfo {
  const c = bars.map((b) => b.c);
  const n = c.length;
  const sma = (p: number) => c.slice(-p).reduce((a, b) => a + b, 0) / Math.min(p, n);
  let g = 0, l = 0;
  for (let i = n - 14; i < n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  const rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  let tr = 0;
  for (let i = n - 14; i < n; i++) tr += Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - c[i - 1]), Math.abs(bars[i].l - c[i - 1]));
  const atr = tr / 14;
  const last20 = bars.slice(-20);
  const high20 = Math.max(...last20.map((b) => b.h));
  const low20 = Math.min(...last20.map((b) => b.l));
  const sma20 = sma(20), sma50 = sma(50);
  const prev = c[n - 2];
  return {
    sym, last, prev, chgPct: ((last - prev) / prev) * 100,
    sma20, sma50, rsi, atr, high20, low20,
    fromHigh20Pct: ((last - high20) / high20) * 100,
    trend: sma20 > sma50 ? "up" : "down",
    candles: { D1: pack(bars, 250) },
  };
}

async function prices(): Promise<Record<Asset, PriceResult>> {
  const out = {} as Record<Asset, PriceResult>;
  await Promise.all(ASSETS.map(async (a) => {
    let p: PriceResult = { error: "no symbol" };
    for (const s of SYMBOLS[a]) {
      try { p = indicators(await yahoo(s)); break; } catch (e) { p = { error: String((e as Error).message || e) }; }
    }
    if (a === "BTC" && !hasPrice(p)) { try { p = indicators(await binanceBTC()); } catch { /* keep the error */ } }
    if (hasPrice(p)) {
      try { Object.assign(p.candles, await intraday(p.sym)); } catch (e) { p.intradayError = String((e as Error).message || e); }
    }
    out[a] = p;
  }));
  return out;
}

// ---------------- Aggregation ----------------
interface Item extends RawItem { text: string; assets: Asset[]; macro: boolean; tier1: boolean }
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9à-ỹ ]/gi, "").replace(/\s+/g, " ").slice(0, 90);

function aggregate(items: Item[], now: number): Record<Asset, Omit<AssetNews, "plan">> {
  const res = {} as Record<Asset, Omit<AssetNews, "plan">>;
  for (const a of ASSETS) {
    let num = 0, den = 0;
    const drivers: Record<string, { k: string; w: number; n: number }> = {};
    const sources = new Set<string>();
    const list: NewsItem[] = [];
    for (const it of items) {
      const own = it.assets.includes(a);
      if (!own && !(it.macro && MACRO_BETA[a] >= 0.5 && it.assets.length === 0)) continue;
      const o = own ? scoreFor(a, it.text) : { s: 0, drivers: [] as Driver[] };
      const mac = it.macro ? macroScore(it.text) : { s: 0, drivers: [] as Driver[] };
      const s = Math.max(-3, Math.min(3, o.s + mac.s * MACRO_BETA[a]));
      const ageH = (now - it.ts) / 3.6e6;
      const w = Math.exp(-ageH / 36) * (it.tier1 ? 1.5 : 1) * (own ? 1 : 0.6);
      if (s !== 0) { num += s * w; den += w; } else den += w * 0.3; // neutral news dilutes a little
      for (const d of [...o.drivers, ...mac.drivers.map((x) => ({ ...x, w: x.w * MACRO_BETA[a] }))]) {
        drivers[d.k] ??= { k: d.k, w: 0, n: 0 };
        drivers[d.k].w += d.w * w; drivers[d.k].n++;
      }
      sources.add(it.source);
      list.push({ title: it.title, link: it.link, ts: it.ts, source: it.source, score: +s.toFixed(2), tier1: it.tier1, macroOnly: !own });
    }
    const bias = den ? num / den / 3 : 0; // -1..1
    const bear = list.filter((x) => x.score < 0).length;
    const bull = list.filter((x) => x.score > 0).length;
    const dv = Object.values(drivers).sort((x, y) => Math.abs(y.w) - Math.abs(x.w));
    res[a] = {
      bias: +bias.toFixed(3), count: list.length, bear, bull, neutral: list.length - bear - bull,
      sourceCount: sources.size,
      bearDrivers: dv.filter((d) => d.w < 0).slice(0, 8).map((d) => ({ k: d.k, n: d.n })),
      bullDrivers: dv.filter((d) => d.w > 0).slice(0, 8).map((d) => ({ k: d.k, n: d.n })),
      news: list.sort((x, y) => y.ts - x.ts).slice(0, 120),
    };
  }
  return res;
}

/** News bias + where price sits → "wait for the rally, then SELL" state. */
export function sellPlan(bias: number, px: PriceResult | undefined): SellPlan {
  if (!hasPrice(px)) return { state: "NO_PRICE", text: "Không lấy được giá" };
  const zLo = px.sma20 + 0.5 * px.atr;
  const zHi = px.sma20 + 1.5 * px.atr;
  const stretched = px.last >= zLo || px.rsi >= 62;
  let state: PlanState, text: string;
  if (bias >= 0.25) {
    state = "AVOID"; text = "Tin tức đang nghiêng TĂNG mạnh – tránh sell ngược sóng, chờ tin đảo chiều.";
  } else if (bias <= -0.08 && stretched) {
    state = "SELL_ZONE"; text = "Tin nghiêng GIẢM + giá đã hồi lên vùng quá mua → vùng canh SELL (chờ nến xác nhận).";
  } else if (bias <= -0.08) {
    state = "WAIT_RALLY"; text = "Tin nghiêng GIẢM nhưng giá đang thấp – KHÔNG đuổi sell, chờ hồi lên vùng sell.";
  } else if (stretched) {
    state = "WATCH"; text = "Giá đã hồi cao nhưng tin tức trung tính – chỉ sell khi có thêm tin xấu.";
  } else {
    state = "NEUTRAL"; text = "Tin trung tính, giá chưa hồi – đứng ngoài.";
  }
  return {
    state, text,
    zone: [+zLo.toFixed(2), +zHi.toFixed(2)],
    invalidation: +(zHi + 1.0 * px.atr).toFixed(2),
    target: +(px.sma20 - 1.0 * px.atr).toFixed(2),
    distToZonePct: +(((zLo - px.last) / px.last) * 100).toFixed(2),
  };
}

export async function buildDesk(): Promise<Desk> {
  const t0 = Date.now();
  const feeds: FeedStatus[] = [];
  const raw: RawItem[] = [];
  const pricesP = prices();
  await Promise.all(FEEDS.map(async (f) => {
    try {
      const items = parseFeed(await get(f.url), f);
      raw.push(...items);
      feeds.push({ name: f.name, ok: true, n: items.length });
    } catch (e) {
      feeds.push({ name: f.name, ok: false, err: String((e as Error).message || e).slice(0, 80) });
    }
  }));

  const now = Date.now();
  const seen = new Set<string>();
  const items: Item[] = [];
  for (const it of raw.sort((a, b) => b.ts - a.ts)) {
    if ((now - it.ts) / 3.6e6 > MAX_AGE_H || it.ts > now + 3.6e6) continue;
    const k = norm(it.title);
    if (seen.has(k)) continue;
    seen.add(k);
    const c = classify(it.title + " " + it.desc, it.feedAsset);
    if (!c.assets.length && !c.macro) continue;
    items.push({ ...it, text: `${it.title}. ${it.desc}`, assets: c.assets, macro: c.macro, tier1: TIER1.test(it.source) });
  }
  if (!items.length) throw new Error("no news from any feed");

  const agg = aggregate(items, now);
  const px = await pricesP;
  const assets = {} as Record<Asset, AssetNews>;
  for (const a of ASSETS) assets[a] = { ...agg[a], plan: sellPlan(agg[a].bias, px[a]) };
  return {
    updated: Date.now(), tookMs: Date.now() - t0, totalItems: items.length,
    sourceCount: new Set(items.map((i) => i.source)).size,
    feeds: feeds.sort((a, b) => a.name.localeCompare(b.name)),
    prices: px, assets,
  };
}

// ---------------- Fast quotes (live price between desk rebuilds) ----------------
export interface Quote { last: number; t: number }

/** Latest price of one symbol: Binance ticker for BTCUSDT, else Yahoo's chart meta (futures ~10 min delayed). */
export async function quote(sym: string): Promise<Quote> {
  if (sym.startsWith("BTCUSDT")) {
    const j = JSON.parse(await get("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT", 6000));
    return { last: +j.price, t: Date.now() };
  }
  const j = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1m`, 6000));
  const m = j.chart.result[0].meta;
  if (!Number.isFinite(m.regularMarketPrice)) throw new Error("no price");
  return { last: m.regularMarketPrice, t: (m.regularMarketTime ?? Date.now() / 1000) * 1000 };
}

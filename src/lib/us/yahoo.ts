// Yahoo Finance public endpoints for US stocks (no login): daily bars with dividends, and the
// fundamentals time series. Unofficial: shapes verified 2026-12-05.
import type { Bar } from "../types";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
/** Yahoo writes share classes with a dash: BRK.B → BRK-B */
export const yahooSymbol = (code: string) => code.replace(/\./g, "-");

async function getJson(url: string, ms = 15000) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms), cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export interface Daily { bars: Bar[]; dividends: { time: number; amount: number }[]; name?: string; exchange?: string; last?: number }

/**
 * OHLCV (split-adjusted, in USD), oldest first. Daily bars: time = UTC midnight of the trading day, like the VN bars;
 * intraday bars (interval 1m, 15m, 60m…): the bar's start time.
 */
export async function getDaily(symbol: string, range = "5y", interval = "1d"): Promise<Daily> {
  const j = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?range=${range}&interval=${interval}&events=div`);
  const r = j.chart?.result?.[0];
  if (!r?.timestamp) throw new Error("no data");
  const q = r.indicators.quote[0];
  const day = interval === "1d" ? (t: number) => Math.floor(t / 86400) * 86400 : (t: number) => t; // US sessions fall inside one UTC day
  const bars: Bar[] = [];
  (r.timestamp as number[]).forEach((t, i) => {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o == null || h == null || l == null || c == null) return;
    const b = { time: day(t), open: o, high: h, low: l, close: c, volume: q.volume[i] ?? 0 };
    if (bars.length && bars[bars.length - 1].time === b.time) bars[bars.length - 1] = b; else bars.push(b);
  });
  const dividends = Object.values((r.events?.dividends ?? {}) as Record<string, { amount: number; date: number }>)
    .map((d) => ({ time: d.date, amount: d.amount })).sort((a, b) => a.time - b.time);
  return { bars, dividends, name: r.meta?.longName ?? r.meta?.shortName, exchange: r.meta?.exchangeName, last: r.meta?.regularMarketPrice };
}

export type Series = { date: string; value: number }[];
const TYPES = [
  "trailingDilutedEPS", "quarterlyDilutedEPS", "quarterlyNetIncome", "quarterlyTotalRevenue",
  "quarterlyStockholdersEquity", "quarterlyTotalLiabilitiesNetMinorityInterest", "quarterlyOrdinarySharesNumber",
  "annualStockholdersEquity", "annualOrdinarySharesNumber", "annualDilutedEPS",
] as const;
export type FundKey = (typeof TYPES)[number];

/** Quarterly / annual fundamentals, each series oldest first. Missing series are empty. */
export async function getFundamentals(symbol: string): Promise<Record<FundKey, Series>> {
  const now = Math.floor(Date.now() / 1000);
  const j = await getJson(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(yahooSymbol(symbol))}?type=${TYPES.join(",")}&period1=${now - 7 * 365 * 86400}&period2=${now}`);
  const out = Object.fromEntries(TYPES.map((t) => [t, [] as Series])) as Record<FundKey, Series>;
  for (const r of j.timeseries?.result ?? []) {
    const k = r.meta?.type?.[0] as FundKey;
    if (!(k in out)) continue;
    out[k] = ((r[k] ?? []) as ({ asOfDate: string; reportedValue?: { raw: number } } | null)[])
      .filter((x): x is { asOfDate: string; reportedValue: { raw: number } } => !!x?.reportedValue && Number.isFinite(x.reportedValue.raw))
      .map((x) => ({ date: x.asOfDate, value: x.reportedValue.raw }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
}

/** Headlines for one ticker (Yahoo Finance RSS). */
export async function getTickerNews(symbol: string) {
  const r = await fetch(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(yahooSymbol(symbol))}&region=US&lang=en-US`, {
    headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000), cache: "no-store",
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

// Vietnamese derivatives: index futures (VN30, VN100) and covered warrants.
import { cached } from "./cache";
import { marketOpenNow } from "./market";
import { getChartBars } from "./providers";
import { getBars, getDerivatives, type DerivativeRaw } from "./providers/vndirect";
import type { Bar } from "./types";

const HOUR = 3600;
const todayVN = () => new Date(Date.now() + 7 * HOUR * 1000).toISOString().slice(0, 10);
const daysUntil = (iso: string) => Math.max(0, Math.round((Date.parse(iso) - Date.parse(todayVN())) / 86400e3));

const listDerivatives = (t: "FU" | "CW") => cached(`deriv:${t}`, marketOpenNow() ? 15 * 60 : 6 * HOUR, () => getDerivatives(t));

/** Last bar and the one before it, for price and change. */
function quote(bars: Bar[]) {
  const last = bars.at(-1), prev = bars.at(-2);
  if (!last) return null;
  return {
    price: last.close, open: last.open, high: last.high, low: last.low, volume: last.volume, time: last.time,
    change: prev ? last.close - prev.close : 0, changePct: prev ? last.close / prev.close - 1 : 0,
  };
}
export type Quote = NonNullable<ReturnType<typeof quote>>;

// ---------------- index futures ----------------

export interface FutureContract {
  /** rolling code traded by brokers, e.g. VN30F1M */
  code: string;
  /** exchange code of the contract it points to today, e.g. 41I1GC000 */
  contract: string | null;
  label: string;
  expiry: string | null;
  daysLeft: number | null;
  openInterest: number | null;
  quote: Quote | null;
  /** futures price minus the index */
  basis: number | null;
}

export interface FuturesBoard {
  index: "VN30" | "VN100";
  indexQuote: Quote | null;
  multiplier: number;
  contracts: FutureContract[];
}

const SLOTS = [
  { suffix: "F1M", label: "Tháng gần nhất" },
  { suffix: "F2M", label: "Tháng kế tiếp" },
  { suffix: "F1Q", label: "Quý gần nhất" },
  { suffix: "F2Q", label: "Quý kế tiếp" },
];

export async function getFuturesBoard(index: "VN30" | "VN100"): Promise<FuturesBoard> {
  const prefix = index === "VN30" ? "VN30" : "V100";
  const today = todayVN();
  const all = await listDerivatives("FU");
  // Exchange contracts still trading, nearest first. On HNX they are always: this month, next month,
  // then the next two quarter months, which is exactly the F1M, F2M, F1Q, F2Q order.
  const live = all
    .filter((d) => d.underlyingAsset === index && /^41I/.test(d.code) && d.lastTradingDate && d.lastTradingDate >= today)
    .sort((a, b) => a.lastTradingDate!.localeCompare(b.lastTradingDate!));
  const [indexBars, ...bars] = await Promise.all([
    getChartBars(index, "D").catch(() => [] as Bar[]),
    ...SLOTS.map((s) => getChartBars(prefix + s.suffix, "D").catch(() => [] as Bar[])),
  ]);
  const indexQuote = quote(indexBars);
  const contracts = SLOTS.map((s, i): FutureContract => {
    const c: DerivativeRaw | undefined = live[i];
    const q = quote(bars[i]);
    return {
      code: prefix + s.suffix, contract: c?.code ?? null, label: s.label,
      expiry: c?.lastTradingDate ?? null, daysLeft: c?.lastTradingDate ? daysUntil(c.lastTradingDate) : null,
      openInterest: c ? c.openInterest : null, quote: q,
      basis: q && indexQuote ? q.price - indexQuote.price : null,
    };
  });
  return { index, indexQuote, multiplier: live[0]?.multiplier || 100_000, contracts };
}

/** Daily basis (VN30F1M close minus VN30 close) for the last `n` sessions. */
export async function getBasisHistory(n = 120): Promise<{ time: number; value: number }[]> {
  const [f, i] = await Promise.all([getChartBars("VN30F1M", "D"), getChartBars("VN30", "D")]);
  const idx = new Map(i.map((b) => [b.time, b.close]));
  return f.flatMap((b) => (idx.has(b.time) ? [{ time: b.time, value: +(b.close - idx.get(b.time)!).toFixed(2) }] : [])).slice(-n);
}

// ---------------- covered warrants ----------------

export interface Warrant {
  code: string; underlying: string; issuer: string; name: string;
  /** VND */
  exercisePrice: number;
  /** warrants needed for one share */
  ratio: number;
  expiry: string; lastTrading: string; daysLeft: number; listedQty: number;
}

export interface WarrantQuote extends Warrant {
  /** VND */
  price: number | null; changePct: number | null; volume: number | null;
  /** underlying price the share must reach at expiry for the buyer to break even, VND */
  breakEven: number | null;
  /** underlying price, VND */
  underlyingPrice: number | null;
  /** how far the underlying must move to break even (positive = must rise) */
  toBreakEven: number | null;
  moneyness: "ITM" | "ATM" | "OTM" | null;
}

const parseRatio = (s?: string) => {
  const m = /^\s*([\d.]+)\s*:\s*([\d.]+)/.exec(s ?? "");
  return m ? +m[1] / +m[2] : NaN;
};

export async function listWarrants(): Promise<Warrant[]> {
  const today = todayVN();
  return (await listDerivatives("CW"))
    .filter((d) => d.cwType === "C" && d.lastTradingDate && d.lastTradingDate >= today)
    .map((d) => ({
      code: d.code, underlying: d.underlyingAsset, issuer: d.issuerName || d.issuer || "", name: d.name,
      exercisePrice: d.exercisePrice ?? NaN, ratio: parseRatio(d.exerciseRatio),
      expiry: d.expiryDate ?? d.lastTradingDate!, lastTrading: d.lastTradingDate!, daysLeft: daysUntil(d.lastTradingDate!),
      listedQty: d.listedQtty ?? 0,
    }))
    .filter((w) => Number.isFinite(w.exercisePrice) && Number.isFinite(w.ratio) && w.ratio > 0)
    .sort((a, b) => a.underlying.localeCompare(b.underlying) || a.lastTrading.localeCompare(b.lastTrading));
}

/** Warrants on one stock, with prices (one chart request per warrant, so only one underlying at a time). */
export async function getWarrantQuotes(underlying: string): Promise<WarrantQuote[]> {
  const ws = (await listWarrants()).filter((w) => w.underlying === underlying);
  const [ubars, ...wbars] = await Promise.all([
    getChartBars(underlying, "D").catch(() => [] as Bar[]),
    // only the last sessions are needed; cached 2 min in session since one stock can have ~50 warrants
    ...ws.map((w) => cached(`cwq:${w.code}`, marketOpenNow() ? 120 : 6 * HOUR, () => getBars(w.code, 14 / 365.25)).catch(() => [] as Bar[])),
  ]);
  const u = ubars.at(-1)?.close;
  const underlyingPrice = u ? u * 1000 : null;
  return ws.map((w, i) => {
    const q = quote(wbars[i]);
    const price = q ? q.price * 1000 : null;
    const breakEven = price != null ? w.exercisePrice + price * w.ratio : null;
    const moneyness = underlyingPrice == null ? null
      : Math.abs(underlyingPrice / w.exercisePrice - 1) < 0.02 ? "ATM" : underlyingPrice > w.exercisePrice ? "ITM" : "OTM";
    return {
      ...w, price, changePct: q ? q.changePct : null, volume: q ? q.volume : null, breakEven, underlyingPrice,
      toBreakEven: breakEven && underlyingPrice ? breakEven / underlyingPrice - 1 : null, moneyness,
    };
  });
}

/** Underlying stocks with warrant counts, most warrants first. */
export async function warrantUnderlyings(): Promise<{ code: string; count: number }[]> {
  const c = new Map<string, number>();
  for (const w of await listWarrants()) c.set(w.underlying, (c.get(w.underlying) ?? 0) + 1);
  return [...c].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

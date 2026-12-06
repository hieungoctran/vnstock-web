// US market (S&P 500): data in the same StockBundle shape as Vietnam, so the same scoring applies.
// Scores live in their own table (us_scores), never mixed with the Vietnamese screens, alerts or medians.
import list from "@/data/sp500.json";
import { analyze, type Analysis } from "../analyze";
import { recordChanges } from "../users";
import { usKey } from "../watchKey";
import { cached, getDb, type ScoreRow } from "../cache";
import { median } from "../indicators";
import type { Bar, FinancialQuarter, RatioMap, StockBundle, StockInfo } from "../types";
import { usMarketOpenNow } from "./clock";
import { getDaily, getFundamentals, type Series } from "./yahoo";

export { yahooSymbol } from "./yahoo";
const HOUR = 3600, DAY = 86400;

export interface UsStock { code: string; name: string; sector: string; industry: string; sub: string }
export const US_STOCKS: UsStock[] = (list as { stocks: UsStock[] }).stocks;
const byCode = new Map(US_STOCKS.map((s) => [s.code, s]));
export const getUsStock = (code: string) => byCode.get(code.toUpperCase());

// ---------------- market hours (New York) ----------------
export { lastUsCloseCutoff, usMarketOpenNow } from "./clock";
const priceTtl = () => (usMarketOpenNow() ? 15 * 60 : 6 * HOUR);

// ---------------- scores table ----------------
function db() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS us_scores (
    code TEXT PRIMARY KEY, floor TEXT, name TEXT, industry TEXT, close REAL, change_pct REAL, avg_value REAL,
    short_score REAL, short_signal TEXT, long_score REAL, long_signal TEXT, pe REAL, pb REAL, roe REAL,
    zone TEXT, zone_score REAL, updated_at INTEGER)`);
  if (!(d.prepare("PRAGMA table_info(us_scores)").all() as { name: string }[]).some((c) => c.name === "zone_days")) d.exec("ALTER TABLE us_scores ADD COLUMN zone_days INTEGER");
  if (!(d.prepare("PRAGMA table_info(us_scores)").all() as { name: string }[]).some((c) => c.name === "reputable")) d.exec("ALTER TABLE us_scores ADD COLUMN reputable INTEGER");
  return d;
}
export function saveUsScore(r: ScoreRow) {
  db().prepare(`INSERT OR REPLACE INTO us_scores (code, floor, name, industry, close, change_pct, avg_value, short_score, short_signal,
    long_score, long_signal, pe, pb, roe, zone, zone_score, zone_days, reputable, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(r.code, r.floor, r.name, r.industry, r.close, r.change_pct, r.avg_value, r.short_score, r.short_signal,
      r.long_score, r.long_signal, r.pe, r.pb, r.roe, r.zone, r.zone_score, r.zone_days ?? null, r.reputable ?? null, r.updated_at);
}
export const listUsScores = () => db().prepare("SELECT * FROM us_scores").all() as unknown as ScoreRow[];
export const getUsScore = (code: string) => db().prepare("SELECT * FROM us_scores WHERE code = ?").get(code) as unknown as ScoreRow | undefined;

// ---------------- bundle ----------------
/** Close of the last bar on or before `date` (YYYY-MM-DD). */
function closeOn(bars: Bar[], date: string): number | undefined {
  const t = Date.parse(date + "T23:59:59Z") / 1000;
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].time <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans >= 0 && t - bars[ans].time < 10 * DAY ? bars[ans].close : undefined;
}
const last = (s: Series) => s.at(-1)?.value;
const uniqByDate = (s: Series) => [...new Map(s.map((x) => [x.date, x])).values()].sort((a, b) => a.date.localeCompare(b.date));

/** Turn Yahoo fundamentals + prices into the VN-style ratio map and histories (pure, for tests). */
export function buildFundamentals(bars: Bar[], f: Awaited<ReturnType<typeof getFundamentals>>, dividends: { time: number; amount: number }[]) {
  const price = bars.at(-1)?.close ?? NaN;
  const today = new Date((bars.at(-1)?.time ?? Date.now() / 1000) * 1000).toISOString().slice(0, 10);
  const ratios: RatioMap = {};
  const put = (k: string, v: number | undefined) => { if (v != null && Number.isFinite(v)) ratios[k] = { value: v, date: today }; };

  // trailing EPS: Yahoo's TTM series, else the sum of the last 4 quarters
  const q = f.quarterlyDilutedEPS;
  const epsTtm = last(f.trailingDilutedEPS) ?? (q.length >= 4 ? q.slice(-4).reduce((a, b) => a + b.value, 0) : undefined);
  put("EPS_TR", epsTtm);
  if (epsTtm != null && epsTtm !== 0) put("PRICE_TO_EARNINGS", price / epsTtm);

  // Yahoo sometimes counts another share class (BRK.B shows class A shares): when reported shares disagree with
  // TTM net income / TTM EPS by more than 3×, rescale every share count to the implied one.
  const ni4 = f.quarterlyNetIncome.length >= 4 ? f.quarterlyNetIncome.slice(-4).reduce((a, b) => a + b.value, 0) : undefined;
  const reported = last(f.quarterlyOrdinarySharesNumber) ?? last(f.annualOrdinarySharesNumber);
  const implied = ni4 && epsTtm && ni4 / epsTtm > 0 ? ni4 / epsTtm : undefined;
  const k = reported && implied && (implied / reported > 3 || reported / implied > 3) ? implied / reported : 1;
  const shares = reported && reported * k;
  const equity = last(f.quarterlyStockholdersEquity) ?? last(f.annualStockholdersEquity);
  if (shares) put("MARKETCAP", price * shares);
  if (shares) put("OUTSTANDING_SHARES", shares);
  if (shares && equity && equity > 0) { put("PRICE_TO_BOOK", (price * shares) / equity); put("BVPS_CR", equity / shares); }

  // ROE: trailing 4-quarter net income over average equity
  const ni = f.quarterlyNetIncome;
  if (ni.length >= 4) {
    const eq = f.quarterlyStockholdersEquity.slice(-5).map((x) => x.value).filter((x) => x > 0);
    if (eq.length) put("ROAE_TR_AVG5Q", ni.slice(-4).reduce((a, b) => a + b.value, 0) / (eq.reduce((a, b) => a + b, 0) / eq.length));
  }
  const rev = f.quarterlyTotalRevenue;
  if (rev.length >= 4 && ratios.MARKETCAP) put("PRICE_TO_SALES", ratios.MARKETCAP.value / rev.slice(-4).reduce((a, b) => a + b.value, 0));

  const yearAgo = (bars.at(-1)?.time ?? 0) - 365 * DAY;
  const div12 = dividends.filter((d) => d.time > yearAgo).reduce((a, d) => a + d.amount, 0);
  if (Number.isFinite(price) && price > 0) put("DIVIDEND_YIELD", div12 / price);

  // history at each reporting date: price on that day / TTM EPS (quarterly) or annual EPS, and price×shares / equity
  const peHistory = uniqByDate([
    ...f.annualDilutedEPS.filter((x) => x.value > 0).map((x) => ({ date: x.date, value: (closeOn(bars, x.date) ?? NaN) / x.value })),
    ...f.trailingDilutedEPS.filter((x) => x.value > 0).map((x) => ({ date: x.date, value: (closeOn(bars, x.date) ?? NaN) / x.value })),
  ].filter((x) => Number.isFinite(x.value)));
  const sharesAt = (date: string) =>
    [...f.quarterlyOrdinarySharesNumber, ...f.annualOrdinarySharesNumber].filter((x) => x.date <= date).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.value;
  const sharesAtK = (date: string) => { const v = sharesAt(date); return v && v * k; };
  const pbHistory = uniqByDate([...f.annualStockholdersEquity, ...f.quarterlyStockholdersEquity]
    .filter((x) => x.value > 0)
    .map((x) => { const s = sharesAtK(x.date), p = closeOn(bars, x.date); return { date: x.date, value: s && p ? (p * s) / x.value : NaN }; })
    .filter((x) => Number.isFinite(x.value)));
  const epsHistory = uniqByDate(f.trailingDilutedEPS);

  // quarterly statements in the VN item codes the long score reads: 23000 net income (parent), 13000 liabilities, 14000 equity
  const dates = [...new Set([...ni, ...f.quarterlyTotalRevenue, ...f.quarterlyStockholdersEquity, ...f.quarterlyTotalLiabilitiesNetMinorityInterest].map((x) => x.date))].sort();
  const at = (s: Series, d: string) => s.find((x) => x.date === d)?.value;
  const financials: FinancialQuarter[] = dates.map((d) => ({
    fiscalDate: d,
    items: Object.fromEntries(Object.entries({ REV: at(f.quarterlyTotalRevenue, d), "23000": at(ni, d), "13000": at(f.quarterlyTotalLiabilitiesNetMinorityInterest, d), "14000": at(f.quarterlyStockholdersEquity, d) })
      .filter(([, v]) => v != null)) as Record<string, number>,
  }));
  return { ratios, peHistory, pbHistory, epsHistory, financials };
}

function industryMedian(industry: string) {
  const peers = listUsScores().filter((s) => s.industry === industry);
  if (peers.length < 5) return undefined;
  return {
    name: industry,
    pe: median(peers.map((p) => p.pe ?? NaN).filter((x) => x > 0 && x < 200)),
    pb: median(peers.map((p) => p.pb ?? NaN).filter((x) => x > 0 && x < 100)),
  };
}

export const getUsBars = (code: string) => cached(`us:daily:${code}`, priceTtl(), () => getDaily(code));

export async function getUsBundle(code: string): Promise<StockBundle | null> {
  const s = getUsStock(code);
  if (!s) return null;
  const [daily, fund] = await Promise.all([
    getUsBars(s.code),
    cached(`us:fund:${s.code}`, DAY, () => getFundamentals(s.code)).catch((e) => { console.warn(`[us ${s.code}]`, String(e)); return null; }),
  ]);
  const info: StockInfo = { code: s.code, floor: daily.exchange === "NMS" || daily.exchange === "NGM" || daily.exchange === "NCM" ? "NASDAQ" : "NYSE", companyName: s.name, shortName: s.name, indexCode: "S&P 500", industry: s.industry };
  const fm = fund ? buildFundamentals(daily.bars, fund, daily.dividends) : { ratios: {}, peHistory: [], pbHistory: [], epsHistory: [], financials: [] };
  return { info, bars: daily.bars, ...fm, foreign: [], proprietary: [], news: [], events: [], industryMedian: industryMedian(s.industry) };
}

export function persistUsScore(b: StockBundle, a: Analysis): ScoreRow {
  const row: ScoreRow = {
    code: b.info.code, floor: b.info.floor, name: b.info.companyName, industry: b.info.industry ?? null,
    close: a.close, change_pct: a.changePct,
    avg_value: (a.avgValue20 || 0) / 1000, // the shared scoring assumes VN prices in thousand VND; US prices are in USD
    short_score: a.short.score, short_signal: a.short.signal, long_score: a.long.score, long_signal: a.long.signal,
    pe: b.ratios.PRICE_TO_EARNINGS?.value ?? null, pb: b.ratios.PRICE_TO_BOOK?.value ?? null, roe: b.ratios.ROAE_TR_AVG5Q?.value ?? null,
    zone: a.zone.zone, zone_score: a.zone.extremity, zone_days: a.zoneDays,
    reputable: a.zone.reputation ? Number(a.zone.reputation.ok) : null, updated_at: Date.now(),
  };
  saveUsScore(row);
  // alerts compare end-of-day states only: outside the New York session the data is the latest close
  if (!usMarketOpenNow()) {
    try { recordChanges({ ...row, code: usKey(row.code) }); } catch (e) { console.error("[alerts] record", e); }
  }
  return row;
}

// ---------------- scan ----------------
export interface UsScanStatus { running: boolean; total: number; done: number; failed: number; startedAt?: number; finishedAt?: number }
const g = globalThis as unknown as { __usScan?: UsScanStatus };
export const usScanStatus = (): UsScanStatus => g.__usScan ?? { running: false, total: 0, done: 0, failed: 0 };

/** Score every S&P 500 stock; stocks already scored after `skipUpdatedSince` are skipped (resume after a restart). */
export async function runUsScan(log: (s: string) => void = () => {}, opts: { skipUpdatedSince?: number } = {}): Promise<UsScanStatus> {
  if (g.__usScan?.running) return g.__usScan;
  const since = opts.skipUpdatedSince;
  const fresh = since ? new Set(listUsScores().filter((r) => r.updated_at >= since && r.zone_days != null && r.reputable != null).map((r) => r.code)) : new Set<string>();
  const todo = US_STOCKS.map((s) => s.code).filter((c) => !fresh.has(c));
  const st: UsScanStatus = { running: true, total: US_STOCKS.length, done: US_STOCKS.length - todo.length, failed: 0, startedAt: Date.now() };
  g.__usScan = st;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const code = todo[next++];
      try {
        const b = await getUsBundle(code);
        const a = b && analyze(b);
        if (b && a) persistUsScore(b, a); else st.failed++;
      } catch (e) { st.failed++; log(`${code}: ${String(e)}`); }
      st.done++;
      if (st.done % 50 === 0) log(`${st.done}/${st.total}`);
    }
  };
  try { await Promise.all(Array.from({ length: 4 }, worker)); } finally { st.running = false; st.finishedAt = Date.now(); }
  return st;
}

// ---------------- indices ----------------
export const US_INDICES: [string, string][] = [["^GSPC", "S&P 500"], ["^IXIC", "Nasdaq"], ["^DJI", "Dow Jones"], ["^RUT", "Russell 2000"]];
export const getIndexBars = (sym: string, range = "1y") => cached(`us:index:${sym}:${range}`, priceTtl(), async () => (await getDaily(sym, range)).bars);

// ---------------- chart bars (live during the New York session) ----------------
export type UsTimeframe = "1m" | "15m" | "1h" | "D";
const INTRADAY: Record<Exclude<UsTimeframe, "D">, [interval: string, range: string]> = { "1m": ["1m", "5d"], "15m": ["15m", "60d"], "1h": ["60m", "6mo"] };

/** Bars for the chart. Daily: the 5-year history with the last sessions refreshed every 15 s while the market is open. */
export async function getUsChartBars(code: string, tf: UsTimeframe): Promise<Bar[]> {
  const live = usMarketOpenNow();
  if (tf === "D") {
    const [hist, recent] = await Promise.all([
      getUsBars(code),
      cached(`us:recent:${code}`, live ? 15 : 10 * 60, () => getDaily(code, "5d")),
    ]);
    const first = recent.bars[0]?.time ?? Infinity;
    return [...hist.bars.filter((b) => b.time < first), ...recent.bars];
  }
  const [interval, range] = INTRADAY[tf];
  return (await cached(`us:intra:${tf}:${code}`, live ? 15 : 10 * 60, () => getDaily(code, range, interval))).bars;
}

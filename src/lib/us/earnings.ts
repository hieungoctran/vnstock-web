// US earnings calendar (S&P 500) with a call made before each report, locked, then graded on the price reaction.
//
// - Calendar: Nasdaq's public earnings calendar (date, before open / after close, EPS forecast; EPS actual afterwards).
//   Nasdaq drops the before/after timing once a report is out, so the timing seen beforehand is kept.
// - Call ("live"): made automatically from data available before the report and never changed afterwards: a direction
//   and an expected size of the move (the stock's average reaction over its previous reports). It is stored
//   only while the report is still ahead (before 9:30 New York time on the day for before-open / unknown timing,
//   before 16:00 for after-close).
// - Calls for reports that happened before this feature existed are recomputed from prices up to the day before
//   ("backtest") and always shown apart from the live record.
// - Direction is hard to call: tested on ~2,000 S&P 500 reports (Dec 2025 – Dec 2026), price-trend, mean-reversion,
//   RSI, 52-week and previous-surprise rules were all right 47–56% of the time; the short-term score rule used here
//   was the steadiest (52% / 54% on each half). The expected size held 62% of the time. The page says so.
// - Grade: the stock's move over the reaction session(s) minus the S&P 500's (excess return), against a noise
//   threshold (median absolute daily excess move over the 60 previous sessions, × √sessions). Final after 5 sessions.
import { cached, getDb } from "../cache";
import { median } from "../indicators";
import { prepareShort, scoreShortAt } from "../scoring/short";
import type { Bar } from "../types";
import { nyOffsetSec, nyParts, usMarketOpenNow } from "./clock";
import { getIndexBars, getUsBars, US_STOCKS } from ".";

export type Timing = "bmo" | "amc" | "unknown";
export type CallDir = "up" | "down" | "none";
export type Verdict = "hit" | "miss" | "flat";
export interface EarningsRow {
  id: string; code: string; name: string; date: string; timing: Timing; fiscal: string | null;
  eps_forecast: number | null; eps_actual: number | null; surprise: number | null;
  call_dir: CallDir | null; call_score: number | null; call_note: string | null; called_at: number | null; call_source: "live" | "backtest" | null;
  exp_move: number | null; in_range: number | null;
  p0: number | null; r1: number | null; x1: number | null; r5: number | null; x5: number | null; thr: number | null;
  verdict: Verdict | null; final: number; updated_at: number;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const DAY = 86400;
const names = new Map(US_STOCKS.map((s) => [s.code, s.name]));
// Nasdaq writes share classes with a slash (BRK/B)
const fromNasdaq = new Map(US_STOCKS.map((s) => [s.code.replace(".", "/"), s.code]));

function db() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS us_earnings (
    id TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT, date TEXT NOT NULL, timing TEXT NOT NULL, fiscal TEXT,
    eps_forecast REAL, eps_actual REAL, surprise REAL,
    call_dir TEXT, call_score REAL, call_note TEXT, called_at INTEGER, call_source TEXT,
    p0 REAL, r1 REAL, x1 REAL, r5 REAL, x5 REAL, thr REAL, verdict TEXT, final INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS us_earnings_date ON us_earnings(date);
    CREATE INDEX IF NOT EXISTS us_earnings_code ON us_earnings(code, date);`);
  const cols = new Set((d.prepare("PRAGMA table_info(us_earnings)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("exp_move")) d.exec("ALTER TABLE us_earnings ADD COLUMN exp_move REAL");
  if (!cols.has("in_range")) d.exec("ALTER TABLE us_earnings ADD COLUMN in_range INTEGER");
  return d;
}

// ---------------- calendar ----------------
const money = (s?: string) => { const x = parseFloat(String(s ?? "").replace(/[$,()]/g, "")); return Number.isFinite(x) ? (/\(/.test(s ?? "") ? -x : x) : null; };
const timingOf = (t?: string): Timing => (t === "time-pre-market" ? "bmo" : t === "time-after-hours" ? "amc" : "unknown");

interface NasdaqRow { symbol: string; name: string; time?: string; eps?: string; surprise?: string; epsForecast?: string; fiscalQuarterEnding?: string }
async function nasdaqDay(date: string): Promise<NasdaqRow[]> {
  const r = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${date}`, {
    headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { data?: { rows?: NasdaqRow[] | null } };
  return j.data?.rows ?? [];
}

/** New York calendar date of `ms`, shifted by `days`. */
export function nyDate(ms: number, days = 0): string {
  const d = new Date(Date.parse(nyParts(ms).ymd + "T12:00:00Z") + days * DAY * 1000);
  return d.toISOString().slice(0, 10);
}
const weekday = (date: string) => { const g = new Date(date + "T12:00:00Z").getUTCDay(); return g >= 1 && g <= 5; };

/** Fetch one day of the calendar and store the S&P 500 reports. Returns how many rows were stored. */
export async function syncDay(date: string, now = Date.now()): Promise<number> {
  const past = date < nyDate(now);
  // results of a day more than 10 days back no longer change; recent and upcoming days refresh every few hours
  const old = date < nyDate(now, -10);
  const rows = await cached(`us:earn:${date}`, old ? 400 * DAY : past ? 12 * 3600 : 4 * 3600, () => nasdaqDay(date));
  const d = db();
  const get = d.prepare("SELECT timing FROM us_earnings WHERE id = ?");
  const up = d.prepare(`INSERT INTO us_earnings (id, code, name, date, timing, fiscal, eps_forecast, eps_actual, surprise, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET fiscal = excluded.fiscal, eps_forecast = COALESCE(excluded.eps_forecast, eps_forecast),
      eps_actual = COALESCE(excluded.eps_actual, eps_actual), surprise = COALESCE(excluded.surprise, surprise),
      timing = CASE WHEN excluded.timing = 'unknown' THEN timing ELSE excluded.timing END, updated_at = excluded.updated_at`);
  let n = 0;
  for (const r of rows) {
    const code = fromNasdaq.get(r.symbol);
    if (!code) continue;
    const id = `${code}-${date}`;
    const t = timingOf(r.time);
    // timing seen once a report is out is not trusted to override a known one (Nasdaq drops it)
    if (!get.get(id) || t !== "unknown" || !past)
      up.run(id, code, names.get(code) ?? r.name, date, t, r.fiscalQuarterEnding ?? null, money(r.epsForecast), money(r.eps), money(r.surprise), now);
    else up.run(id, code, names.get(code) ?? r.name, date, "unknown", r.fiscalQuarterEnding ?? null, money(r.epsForecast), money(r.eps), money(r.surprise), now);
    n++;
  }
  return n;
}

// ---------------- the call ----------------
/**
 * Direction call for a report, from daily bars up to and including index j (the last session before the report): pure,
 * so the same rule makes live calls and the backtest. Rule: the short-term technical score (trend + momentum,
 * −100…+100) going into the report: ≥ +30 → "up", ≤ −30 → "down", else no call.
 */
export function makeCall(bars: Bar[], j: number): { dir: CallDir; score: number; note: string } {
  if (j < 60) return { dir: "none", score: 0, note: "Chưa đủ lịch sử giá" };
  const sc = scoreShortAt(prepareShort(bars.slice(0, j + 1), []), j).score;
  const dir: CallDir = sc >= 30 ? "up" : sc <= -30 ? "down" : "none";
  const note = `Điểm kỹ thuật ngắn hạn ${sc > 0 ? "+" : ""}${sc} trước ngày báo cáo: ${dir === "up" ? "xu hướng tăng" : dir === "down" ? "xu hướng giảm" : "chưa rõ xu hướng (|điểm| < 30)"}`;
  return { dir, score: sc, note };
}

/** Expected size of the move: average absolute excess reaction over the stock's last (up to 4) graded reports before `date`. */
export function expectedMove(code: string, date: string): number | null {
  const prev = db().prepare("SELECT x1 FROM us_earnings WHERE code = ? AND date < ? AND x1 IS NOT NULL ORDER BY date DESC LIMIT 4").all(code, date) as { x1: number }[];
  return prev.length >= 2 ? prev.reduce((a, r) => a + Math.abs(r.x1), 0) / prev.length : null;
}
/** The actual move counts as "in range" up to 1.25 × the expected size. */
export const RANGE_K = 1.25;

// ---------------- grading ----------------
/** Index of the last bar whose day is before `date`, and of the first bar on or after it. */
function around(bars: Bar[], date: string) {
  const t = Date.parse(date + "T00:00:00Z") / 1000;
  let before = -1;
  for (let i = 0; i < bars.length && bars[i].time < t; i++) before = i;
  return { before, on: before + 1 < bars.length && bars[before + 1].time === t ? before + 1 : -1 };
}

/**
 * Reaction to a report (pure). Before-open: from the previous close to the report day's close. After-close: from the
 * report day's close to the next session's. Unknown timing: previous close to the session after the report day (covers both).
 */
export function gradeReport(bars: Bar[], index: Bar[], date: string, timing: Timing, dir: CallDir) {
  const { before, on } = around(bars, date);
  if (before < 61) return null;
  const p0i = timing === "amc" ? on : before;
  if (p0i < 0) return null;
  const react = timing === "bmo" ? p0i + 1 : timing === "amc" ? p0i + 1 : p0i + 2;
  const sessions = timing === "unknown" ? 2 : 1;
  const ix = new Map(index.map((b) => [b.time, b.close]));
  const exRet = (a: number, b: number) => {
    const ia = ix.get(bars[a].time), ib = ix.get(bars[b].time);
    return ia && ib ? bars[b].close / bars[a].close - ib / ia : null;
  };
  // noise: typical one-session excess move before the report
  const daily: number[] = [];
  for (let i = p0i - 60; i < p0i; i++) { const x = exRet(i, i + 1); if (x != null) daily.push(Math.abs(x)); }
  const thr = daily.length >= 30 ? median(daily) * Math.sqrt(sessions) : null;
  const p0 = bars[p0i].close;
  const r1 = react < bars.length ? bars[react].close / p0 - 1 : null;
  const x1 = react < bars.length ? exRet(p0i, react) : null;
  const k5 = react + 4;
  const r5 = k5 < bars.length ? bars[k5].close / p0 - 1 : null;
  const x5 = k5 < bars.length ? exRet(p0i, k5) : null;
  let verdict: Verdict | null = null;
  if (x1 != null && thr != null && dir !== "none") {
    const s = dir === "up" ? x1 : -x1;
    verdict = s > thr ? "hit" : s < -thr ? "miss" : "flat";
  }
  return { p0, r1, x1, r5, x5, thr, verdict, final: r5 != null };
}

/** When the report counts as "out": 9:30 New York time on the day (before-open / unknown), 16:00 for after-close. */
export function reportTime(date: string, timing: Timing): number {
  const off = nyOffsetSec(Date.parse(date + "T12:00:00Z") / 1000); // −4 h in summer, −5 h in winter
  return Date.parse(date + (timing === "amc" ? "T16:00:00Z" : "T09:30:00Z")) - off * 1000;
}

// ---------------- jobs ----------------
const last = (bars: Bar[], beforeMs: number) => { let j = -1; for (let i = 0; i < bars.length && bars[i].time * 1000 < beforeMs; i++) j = i; return j; };

/** Lock calls for reports still ahead (within a week). */
export async function lockCalls(now = Date.now()): Promise<number> {
  const d = db();
  // a call locked before the stock had graded history gets its expected size once it has (still before the report)
  const fill = d.prepare("UPDATE us_earnings SET exp_move = ? WHERE id = ?");
  for (const e of d.prepare("SELECT * FROM us_earnings WHERE call_source = 'live' AND exp_move IS NULL AND x1 IS NULL AND date >= ?").all(nyDate(now)) as unknown as EarningsRow[])
    if (now < reportTime(e.date, e.timing)) { const x = expectedMove(e.code, e.date); if (x != null) fill.run(x, e.id); }
  const due = d.prepare("SELECT * FROM us_earnings WHERE call_dir IS NULL AND date >= ? AND date <= ?").all(nyDate(now), nyDate(now, 7)) as unknown as EarningsRow[];
  if (!due.length) return 0;
  const set = d.prepare("UPDATE us_earnings SET call_dir = ?, call_score = ?, call_note = ?, exp_move = ?, called_at = ?, call_source = 'live', updated_at = ? WHERE id = ? AND call_dir IS NULL");
  let n = 0;
  for (const e of due) {
    if (now >= reportTime(e.date, e.timing)) continue; // too late: the report may be out
    const bars = (await getUsBars(e.code).catch(() => null))?.bars;
    if (!bars) continue;
    // last completed session (today's bar is still forming while the market is open)
    const j = usMarketOpenNow(now) ? last(bars, Date.parse(nyDate(now) + "T00:00:00Z")) : bars.length - 1;
    const c = makeCall(bars, j);
    set.run(c.dir, c.score, c.note, expectedMove(e.code, e.date), now, now, e.id);
    n++;
  }
  return n;
}

/** Recompute calls for past reports that never had a live call (prices up to the session before the report). */
export async function backfillCalls(now = Date.now()): Promise<number> {
  const d = db();
  const due = d.prepare("SELECT * FROM us_earnings WHERE call_dir IS NULL AND date < ?").all(nyDate(now)) as unknown as EarningsRow[];
  if (!due.length) return 0;
  const set = d.prepare("UPDATE us_earnings SET call_dir = ?, call_score = ?, call_note = ?, called_at = ?, call_source = 'backtest', updated_at = ? WHERE id = ? AND call_dir IS NULL");
  let n = 0;
  for (const e of due) {
    const bars = (await getUsBars(e.code).catch(() => null))?.bars;
    if (!bars) continue;
    const { before } = around(bars, e.date);
    const c = makeCall(bars, before);
    set.run(c.dir, c.score, c.note, now, now, e.id);
    n++;
  }
  return n;
}

/** Grade every report that is out and not final yet. */
export async function gradeEarnings(now = Date.now()): Promise<number> {
  const d = db();
  const due = (d.prepare("SELECT * FROM us_earnings WHERE final = 0 AND call_dir IS NOT NULL AND date <= ? ORDER BY date").all(nyDate(now)) as unknown as EarningsRow[])
    .filter((e) => now >= reportTime(e.date, e.timing));
  if (!due.length) return 0;
  const index = await getIndexBars("^GSPC", "2y");
  const set = d.prepare("UPDATE us_earnings SET p0 = ?, r1 = ?, x1 = ?, r5 = ?, x5 = ?, thr = ?, verdict = ?, final = ?, exp_move = ?, in_range = ?, updated_at = ? WHERE id = ?");
  let n = 0;
  for (const e of due) {
    const bars = (await getUsBars(e.code).catch(() => null))?.bars;
    if (!bars) continue;
    const g = gradeReport(bars, index, e.date, e.timing, e.call_dir ?? "none");
    if (!g) continue;
    // backtest rows get their expected size from the reports before them (graded first: rows go in date order)
    const exp = e.exp_move ?? expectedMove(e.code, e.date);
    const inRange = exp != null && g.x1 != null ? (Math.abs(g.x1) <= exp * RANGE_K ? 1 : 0) : null;
    set.run(g.p0, g.r1, g.x1, g.r5, g.x5, g.thr, g.verdict, g.final ? 1 : 0, exp, inRange, now, e.id);
    n++;
  }
  return n;
}

const g = globalThis as unknown as { __earnRun?: number; __earnBusy?: boolean };
/** Scheduler entry: calendar for the past year (old days cached for good) and the next 3 weeks, then calls and grades. Hourly. */
export async function earningsTick(log: (s: string) => void = () => {}, now = Date.now()) {
  if (g.__earnBusy || (g.__earnRun && now - g.__earnRun < 3600e3)) return;
  g.__earnBusy = true;
  try {
    let days = 0;
    for (let k = -380; k <= 21; k++) {
      const date = nyDate(now, k);
      if (!weekday(date)) continue;
      try { await syncDay(date, now); days++; } catch (e) { log(`calendar ${date}: ${String(e)}`); }
      await new Promise((r) => setTimeout(r, 250)); // gentle on Nasdaq
    }
    // past reports first, so upcoming calls get their expected size from the graded history
    const back = await backfillCalls(now);
    const graded = await gradeEarnings(now);
    const locked = await lockCalls(now);
    g.__earnRun = now;
    log(`earnings: ${days} days synced, ${locked} calls locked, ${back} backtest calls, ${graded} graded`);
  } finally { g.__earnBusy = false; }
}

// ---------------- reading ----------------
export function listEarnings(from: string, to: string): EarningsRow[] {
  return db().prepare("SELECT * FROM us_earnings WHERE date >= ? AND date <= ? ORDER BY date, code").all(from, to) as unknown as EarningsRow[];
}

export interface Record_ { hit: number; miss: number; flat: number; none: number; pending: number; inRange: number; ranged: number }
export function earningsRecord(source: "live" | "backtest", code?: string): Record_ {
  const rows = db().prepare(`SELECT call_dir, verdict, final, in_range FROM us_earnings WHERE call_source = ?${code ? " AND code = ?" : ""}`)
    .all(...(code ? [source, code] : [source])) as { call_dir: CallDir; verdict: Verdict | null; final: number; in_range: number | null }[];
  const r: Record_ = { hit: 0, miss: 0, flat: 0, none: 0, pending: 0, inRange: 0, ranged: 0 };
  for (const x of rows) {
    if (x.in_range != null) { r.ranged++; r.inRange += x.in_range; }
    if (x.call_dir === "none") r.none++;
    else if (!x.verdict) r.pending++;
    else r[x.verdict]++;
  }
  return r;
}

/** The stock's next report that is not out yet, if one is on the calendar. */
export function nextEarnings(code: string, now = Date.now()): EarningsRow | undefined {
  return (db().prepare("SELECT * FROM us_earnings WHERE code = ? AND date >= ? ORDER BY date LIMIT 2").all(code, nyDate(now)) as unknown as EarningsRow[])
    .find((e) => now < reportTime(e.date, e.timing));
}

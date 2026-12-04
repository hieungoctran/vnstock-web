// Event calendar history for the gold / bitcoin / oil desk, and how well each call held up.
//
// Integrity rules (this is a premium track record, so it must not be editable in hindsight):
// - every analysis received is archived (commodity_analyses);
// - an event's "call" (expected direction per asset) is taken from the latest analysis received
//   BEFORE the event time; an analysis that arrives after the event can no longer change it;
// - the time of an analysis is the server's receive time (pushes) or its generatedAt (the copy bundled in git);
// - grading is mechanical: the H1 close just before the release vs the close 1, 4 and 24 hours later
//   (Yahoo hourly bars); the verdict uses the 4-hour move, and a move inside ordinary hourly noise
//   counts as "flat" (neither right nor wrong). A "mixed" call is not graded.
import type { Analysis, BiasDir, CalendarEvent, EventBias } from ".";
import { getDb } from "../cache";
import type { Asset } from "./sentiment";

export const HORIZONS = [1, 4, 24] as const;
export type Horizon = (typeof HORIZONS)[number];
/** horizon the verdict is based on: long enough to settle the first spike, short enough not to mix in the next release */
export const MAIN_H: Horizon = 4;
/** a move counts once it exceeds this many "typical hourly moves" scaled by √hours */
export const NOISE_K = 1;
const SYMS: Record<Asset, string> = { XAU: "GC=F", BTC: "BTC-USD", OIL: "CL=F" };
const ASSET_LIST: Asset[] = ["XAU", "BTC", "OIL"];

export type Verdict = "hit" | "miss" | "flat" | "ungraded" | "pending" | "nodata";
export interface AssetGrade {
  dir: BiasDir; note: string;
  p0?: number; p0At?: number;
  moves: Partial<Record<Horizon, number>>; // % change from p0
  noisePct?: number;                        // typical 1-hour move, %
  verdict: Verdict;
}
export interface EventRow {
  id: string; at: number | null; event: string; impact: string; dateText: string;
  callAsOf: string | null; callAt: number | null;          // analysis the call comes from
  bias: Partial<Record<Asset, EventBias>>;
  result: { actual: string; note?: string; asOf: string } | null;
  grades: Partial<Record<Asset, AssetGrade>>;
  gradedAt: number | null; final: boolean;
}

function db() {
  const d = getDb();
  d.exec(`
    CREATE TABLE IF NOT EXISTS commodity_analyses (
      as_of TEXT NOT NULL, received_at INTEGER NOT NULL, json TEXT NOT NULL,
      PRIMARY KEY (as_of, received_at)
    );
    CREATE TABLE IF NOT EXISTS commodity_events (
      id TEXT PRIMARY KEY, at INTEGER, event TEXT NOT NULL, impact TEXT NOT NULL, date_text TEXT NOT NULL,
      call_as_of TEXT, call_at INTEGER, bias TEXT NOT NULL DEFAULT '{}',
      result TEXT, grades TEXT NOT NULL DEFAULT '{}', graded_at INTEGER, final INTEGER NOT NULL DEFAULT 0
    );
  `);
  return d;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Stable id: the analysis' own id, else time + event name. Ongoing items (no time) are not tracked. */
export const eventId = (c: CalendarEvent) => c.id?.trim() || (c.at ? `${new Date(c.at).toISOString().slice(0, 16)}|${norm(c.event).slice(0, 40)}` : null);
export const eventTime = (c: CalendarEvent) => { const t = c.at ? Date.parse(c.at) : NaN; return Number.isFinite(t) ? t : null; };

/**
 * Archive an analysis and update the event table.
 * `receivedAt` must be when the server got it (or the bundled copy's generatedAt): calls are only taken for events after it.
 */
export function ingestAnalysis(a: Analysis, receivedAt: number) {
  const d = db();
  const seen = d.prepare("SELECT 1 FROM commodity_analyses WHERE as_of = ? AND json = ?").get(a.asOf, JSON.stringify(a));
  if (seen) return;
  d.prepare("INSERT OR IGNORE INTO commodity_analyses (as_of, received_at, json) VALUES (?, ?, ?)").run(a.asOf, receivedAt, JSON.stringify(a));

  const get = d.prepare("SELECT id, at, call_at FROM commodity_events WHERE id = ?");
  for (const c of a.calendar) {
    const id = eventId(c), at = eventTime(c);
    if (!id || at == null) continue;
    const row = get.get(id) as { id: string; at: number | null; call_at: number | null } | undefined;
    const before = receivedAt < at;
    if (!row) {
      // an event first seen after it happened has no call at all
      d.prepare(`INSERT INTO commodity_events (id, at, event, impact, date_text, call_as_of, call_at, bias) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, at, c.event, c.impact, c.date, before ? a.asOf : null, before ? receivedAt : null, before ? JSON.stringify(c.bias ?? {}) : "{}");
    } else if (before && (row.call_at == null || receivedAt >= row.call_at)) {
      // newer pre-event analysis: refresh the call (and the time, if it was rescheduled before it happened)
      d.prepare(`UPDATE commodity_events SET at = ?, event = ?, impact = ?, date_text = ?, call_as_of = ?, call_at = ?, bias = ?,
                 grades = '{}', graded_at = NULL, final = 0 WHERE id = ?`)
        .run(at, c.event, c.impact, c.date, a.asOf, receivedAt, JSON.stringify(c.bias ?? {}), id);
    }
  }
  // what actually came out, written by the analysis after the release
  for (const r of a.results ?? []) {
    const row = get.get(r.id) as { at: number | null } | undefined;
    if (!row || row.at == null || receivedAt < row.at) continue;
    d.prepare("UPDATE commodity_events SET result = ? WHERE id = ?").run(JSON.stringify({ actual: r.actual, note: r.note, asOf: a.asOf }), r.id);
  }
}

function toRow(r: Record<string, unknown>): EventRow {
  return {
    id: r.id as string, at: r.at as number | null, event: r.event as string, impact: r.impact as string, dateText: r.date_text as string,
    callAsOf: r.call_as_of as string | null, callAt: r.call_at as number | null,
    bias: JSON.parse(r.bias as string), result: r.result ? JSON.parse(r.result as string) : null,
    grades: JSON.parse(r.grades as string), gradedAt: r.graded_at as number | null, final: !!r.final,
  };
}
export function listEvents(): EventRow[] {
  return (db().prepare("SELECT * FROM commodity_events ORDER BY at").all() as Record<string, unknown>[]).map(toRow);
}

// ---------------- grading ----------------
export interface HBar { t: number; c: number } // bar start (ms), close

/** Grade one asset's call from hourly bars (bar start times in ms). Pure, for tests. */
export function gradeAsset(bias: EventBias, at: number, bars: HBar[], now: number): AssetGrade {
  const g: AssetGrade = { dir: bias.dir, note: bias.note, moves: {}, verdict: "pending" };
  const H = 3600e3;
  // last bar fully closed before the release
  const pre = bars.filter((b) => b.t + H <= at);
  const b0 = pre.at(-1);
  if (!b0 || at - (b0.t + H) > 72 * H) { g.verdict = now - at > 3 * 86400e3 ? "nodata" : "pending"; return g; }
  g.p0 = b0.c; g.p0At = b0.t + H;
  // typical hourly move before the event: median |return| of the previous 48 bars
  const r = pre.slice(-49).map((b, i, a) => (i ? Math.abs(b.c / a[i - 1].c - 1) : NaN)).filter(Number.isFinite).sort((x, y) => x - y);
  if (r.length >= 10) g.noisePct = r[Math.floor(r.length / 2)] * 100;
  for (const h of HORIZONS) {
    const target = at + h * H;
    if (now < target) continue;
    // last bar closed by the target that includes trading after the release
    const b = bars.filter((x) => x.t + H <= target + 1 && x.t + H > at).at(-1);
    if (b) g.moves[h] = (b.c / g.p0 - 1) * 100;
  }
  const m = g.moves[MAIN_H];
  if (m == null) { g.verdict = now - at > 3 * 86400e3 ? "nodata" : "pending"; return g; }
  if (bias.dir === "mixed") { g.verdict = "ungraded"; return g; }
  const thr = (g.noisePct ?? 0) * NOISE_K * Math.sqrt(MAIN_H);
  if (Math.abs(m) <= thr) g.verdict = "flat";
  else g.verdict = (m > 0) === (bias.dir === "up") ? "hit" : "miss";
  return g;
}

async function hourly(sym: string): Promise<HBar[]> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1mo&interval=60m`, {
    headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const res = (await r.json()).chart.result[0];
  const c = res.indicators.quote[0].close as (number | null)[];
  return (res.timestamp as number[]).map((t, i) => ({ t: t * 1000, c: c[i] as number })).filter((b) => b.c != null);
}

let lastRun = 0;
let running: Promise<number> | null = null;
/** Grade every past event that is not final yet. Runs at most every 10 minutes; returns how many were updated. */
export function gradeEvents(now = Date.now(), fetchBars: (sym: string) => Promise<HBar[]> = hourly): Promise<number> {
  if (running) return running;
  const due = listEvents().filter((e) => e.at != null && e.at + 3600e3 <= now && !e.final);
  // price fetches at most every 10 minutes (nothing due costs nothing)
  if (!due.length || now - lastRun < 10 * 60_000) return Promise.resolve(0);
  lastRun = now;
  running = (async () => {
    const cache = new Map<Asset, Promise<HBar[]>>();
    const bars = (a: Asset) => { if (!cache.has(a)) cache.set(a, fetchBars(SYMS[a])); return cache.get(a)!; };
    let n = 0;
    for (const e of due) {
      const grades: EventRow["grades"] = {};
      for (const a of ASSET_LIST) {
        const b = e.bias[a];
        if (!b) continue;
        try { grades[a] = gradeAsset(b, e.at!, await bars(a), now); } catch { grades[a] = e.grades[a] ?? { dir: b.dir, note: b.note, moves: {}, verdict: "pending" }; }
      }
      const done = Object.values(grades).every((g) => g && (g.verdict === "nodata" || g.moves[24] != null));
      // final once the 24h move is in (or the data is gone): never re-graded after that
      db().prepare("UPDATE commodity_events SET grades = ?, graded_at = ?, final = ? WHERE id = ?")
        .run(JSON.stringify(grades), now, done || now - e.at! > 7 * 86400e3 ? 1 : 0, e.id);
      n++;
    }
    return n;
  })().finally(() => { running = null; });
  return running;
}

/** Hit rate per asset over graded calls (hits / (hits + misses)); flat and ungraded are counted separately. */
export function trackRecord(rows: EventRow[]) {
  const out = {} as Record<Asset | "ALL", { hit: number; miss: number; flat: number; ungraded: number }>;
  for (const k of [...ASSET_LIST, "ALL"] as const) out[k] = { hit: 0, miss: 0, flat: 0, ungraded: 0 };
  for (const e of rows) for (const a of ASSET_LIST) {
    const v = e.grades[a]?.verdict;
    if (v === "hit" || v === "miss" || v === "flat" || v === "ungraded") { out[a][v]++; out.ALL[v]++; }
  }
  return out;
}

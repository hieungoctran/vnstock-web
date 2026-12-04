// Data for the "Vàng · BTC · Dầu" page:
// - the news/price desk, rebuilt from the web at most every 15 minutes (stale copy served while it refreshes);
// - the daily multi-source analysis, pushed by the daily research task (POST /api/hang-hoa/analysis)
//   and kept in SQLite; until the first push, the copy bundled in src/data is used.
import zlib from "node:zlib";
import seed from "@/data/commodity-analysis.json";
import { getDb } from "../cache";
import { ingestAnalysis } from "./events";
import { ASSETS, buildDesk, hasPrice, quote, type Desk, type Quote } from "./fetch";
import type { Asset } from "./sentiment";

export * from "./fetch";
export { gradeEvents, gradeAsset, listEvents, trackRecord, HORIZONS, MAIN_H, type AssetGrade, type EventRow, type Horizon, type Verdict } from "./events";
export type { Asset } from "./sentiment";

const DESK_KEY = "commodities:desk";
const ANALYSIS_KEY = "commodities:analysis";
const DESK_TTL_MS = 15 * 60_000;
const FOREVER = 8.64e15;

const pack = (v: unknown) => zlib.gzipSync(JSON.stringify(v));
const unpack = <T,>(raw: string | Uint8Array): T =>
  JSON.parse(typeof raw === "string" ? raw : zlib.gunzipSync(raw).toString("utf8")) as T;

function readRow(key: string) {
  return getDb().prepare("SELECT value, expires FROM kv WHERE key = ?").get(key) as
    | { value: string | Uint8Array; expires: number } | undefined;
}
function writeRow(key: string, value: unknown, expires: number) {
  getDb().prepare("INSERT OR REPLACE INTO kv (key, value, expires) VALUES (?, ?, ?)").run(key, pack(value), expires);
}

let refreshing: Promise<Desk> | null = null;
function refreshDesk(): Promise<Desk> {
  refreshing ??= buildDesk()
    .then((d) => { writeRow(DESK_KEY, d, d.updated + DESK_TTL_MS); return d; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** Latest desk. A stale copy is returned at once (and refreshed in the background); only a first visit waits. */
export async function getDesk(opts: { force?: boolean } = {}): Promise<Desk | null> {
  const row = readRow(DESK_KEY);
  if (row && !opts.force) {
    if (row.expires <= Date.now()) refreshDesk().catch((e) => console.warn("[hang-hoa] refresh failed:", e.message));
    return unpack<Desk>(row.value);
  }
  try { return await refreshDesk(); } catch (e) {
    console.warn("[hang-hoa] build failed:", (e as Error).message);
    return row ? unpack<Desk>(row.value) : null;
  }
}

// ---------------- Daily analysis ----------------
export interface AssetAnalysis {
  name: string; bias: string; verdict: string; conviction: number; summary: string;
  bear: string[]; bull: string[];
  levels: { sellZones: string[]; supports: string[]; note: string };
  plan: string;
}
/** Expected price reaction of one asset to a scheduled event: direction of the base case, plus the "if … then …" note. */
export type BiasDir = "up" | "down" | "mixed";
export interface EventBias { dir: BiasDir; note: string }
export interface CalendarEvent {
  /** stable across days, e.g. "2026-12-10-fomc" */
  id?: string;
  /** release time, ISO with offset (e.g. "2026-12-09T22:30:00+07:00"); absent for ongoing themes */
  at?: string;
  date: string; event: string; impact: string; bias?: Partial<Record<Asset, EventBias>>;
}
/** what actually came out, for events released since the previous analysis */
export interface EventResult { id: string; actual: string; note?: string }

export interface Analysis {
  asOf: string; generatedAt?: string;
  macro: { title: string; bias?: string; points: string[]; sellLogic: string; risk: string };
  assets: Record<Asset, AssetAnalysis>;
  calendar: CalendarEvent[];
  sources: { name: string; url: string }[];
  results?: EventResult[];
}

const strArr = (v: unknown, min = 1) => Array.isArray(v) && v.length >= min && v.every((x) => typeof x === "string" && x.trim());
const str = (v: unknown) => typeof v === "string" && v.trim().length > 0;

/** Same rules as market-news-sell/scripts/save-analysis.mjs. Returns the list of problems (empty = valid). */
export function checkAnalysis(a: unknown): string[] {
  const errs: string[] = [];
  const need = (c: unknown, msg: string) => { if (!c) errs.push(msg); };
  if (!a || typeof a !== "object") return ["không phải object JSON"];
  const x = a as Partial<Analysis>;
  need(typeof x.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.asOf), "asOf phải dạng YYYY-MM-DD");
  const m = x.macro;
  need(m && str(m.title) && str(m.sellLogic) && str(m.risk), "macro thiếu title/sellLogic/risk");
  need(m && strArr(m.points, 3), "macro.points cần ≥3 dòng");
  for (const k of ["XAU", "BTC", "OIL"] as Asset[]) {
    const s = x.assets?.[k];
    if (!s) { errs.push(`thiếu assets.${k}`); continue; }
    for (const f of ["name", "bias", "verdict", "summary", "plan"] as const) need(str(s[f]), `${k}.${f} trống`);
    need(Number.isInteger(s.conviction) && s.conviction >= 1 && s.conviction <= 5, `${k}.conviction phải 1–5`);
    need(strArr(s.bear, 2), `${k}.bear cần ≥2 ý`);
    need(strArr(s.bull, 1), `${k}.bull cần ≥1 ý`);
    need(strArr(s.levels?.sellZones, 1) && strArr(s.levels?.supports, 1), `${k}.levels thiếu sellZones/supports`);
    need(typeof s.levels?.note === "string", `${k}.levels.note phải là chuỗi`);
  }
  need(Array.isArray(x.calendar) && x.calendar.length >= 2 && x.calendar.every((c) => c?.date && c.event && c.impact), "calendar cần ≥2 mục có date/event/impact");
  for (const c of Array.isArray(x.calendar) ? x.calendar : []) {
    if (c?.bias == null) continue;
    const ok = typeof c.bias === "object" && Object.entries(c.bias).every(([k, b]) =>
      ["XAU", "BTC", "OIL"].includes(k) && b && ["up", "down", "mixed"].includes(b.dir) && str(b.note));
    need(ok, `calendar "${c.event}": bias phải dạng {XAU|BTC|OIL: {dir: up|down|mixed, note}}`);
  }
  for (const c of Array.isArray(x.calendar) ? x.calendar : []) {
    if (c?.at != null) need(typeof c.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(c.at), `calendar "${c?.event}": at phải dạng ISO có múi giờ, vd 2026-12-09T22:30:00+07:00`);
    if (c?.id != null) need(typeof c.id === "string" && /^[a-z0-9][a-z0-9-]{2,60}$/.test(c.id), `calendar "${c?.event}": id chỉ gồm a-z, 0-9, dấu -`);
  }
  if (x.results != null) need(Array.isArray(x.results) && x.results.every((r) => r && str(r.id) && str(r.actual)), "results phải là mảng {id, actual, note?}");
  need(Array.isArray(x.sources) && x.sources.length >= 8 && x.sources.every((s) => s?.name && /^https?:\/\//.test(s.url)), "sources cần ≥8 mục có name + url http(s)");
  return errs;
}

let seedIngested = false;
/** The bundled copy enters the event history once, timed by its own generatedAt (it is in git, so it cannot be back-dated). */
function ingestSeed() {
  if (seedIngested) return;
  seedIngested = true;
  const s = seed as Analysis;
  const t = Date.parse(s.generatedAt ?? "");
  if (Number.isFinite(t)) { try { ingestAnalysis(s, t); } catch (e) { console.warn("[hang-hoa] seed ingest:", (e as Error).message); } }
}

export function getAnalysis(): Analysis {
  ingestSeed();
  const row = readRow(ANALYSIS_KEY);
  const stored = row ? unpack<Analysis>(row.value) : null;
  const bundled = seed as Analysis;
  // a redeploy may bundle a newer copy than the stored one
  return stored && stored.asOf >= bundled.asOf ? stored : bundled;
}

/** Store a pushed analysis. Its calls count for events after `receivedAt` (the server's clock, not the file's). */
export function saveAnalysis(a: Analysis, receivedAt = Date.now()) {
  ingestSeed();
  writeRow(ANALYSIS_KEY, { ...a, generatedAt: a.generatedAt ?? new Date(receivedAt).toISOString() }, FOREVER);
  ingestAnalysis(a, receivedAt);
}

// ---------------- Live quotes ----------------
const QUOTE_TTL_MS = 15_000;
let quoteCache: { at: number; data: Partial<Record<Asset, Quote>> } | null = null;
let quoteFlight: Promise<Partial<Record<Asset, Quote>>> | null = null;

/** Latest price per asset, for the symbols the desk's chart uses. Shared by all visitors, at most one fetch per 15 s. */
export async function getQuotes(): Promise<Partial<Record<Asset, Quote>>> {
  if (quoteCache && Date.now() - quoteCache.at < QUOTE_TTL_MS) return quoteCache.data;
  quoteFlight ??= (async () => {
    const row = readRow(DESK_KEY);
    const desk = row ? unpack<Desk>(row.value) : null;
    const out: Partial<Record<Asset, Quote>> = {};
    await Promise.all(ASSETS.map(async (a) => {
      const p = desk?.prices[a];
      const sym = p && hasPrice(p) ? p.sym : ({ XAU: "GC=F", BTC: "BTC-USD", OIL: "CL=F" } as const)[a];
      try { out[a] = await quote(sym); } catch {
        if (a === "BTC") { try { out[a] = await quote("BTCUSDT"); } catch { /* none */ } }
      }
    }));
    // keep the previous price for an asset whose source failed this time
    const data = { ...quoteCache?.data, ...out };
    quoteCache = { at: Date.now(), data };
    return data;
  })().finally(() => { quoteFlight = null; });
  return quoteFlight;
}

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const DB_PATH = process.env.VNSTOCK_DB ?? path.join(process.cwd(), "data", "cache.db");

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scores (
      code TEXT PRIMARY KEY,
      floor TEXT,
      name TEXT,
      industry TEXT,
      close REAL,
      change_pct REAL,
      avg_value REAL,
      short_score REAL,
      short_signal TEXT,
      long_score REAL,
      long_signal TEXT,
      pe REAL,
      pb REAL,
      roe REAL,
      updated_at INTEGER
    );
  `);
  // columns added later
  const cols = new Set((db.prepare("PRAGMA table_info(scores)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("zone")) db.exec("ALTER TABLE scores ADD COLUMN zone TEXT");
  if (!cols.has("zone_score")) db.exec("ALTER TABLE scores ADD COLUMN zone_score REAL");
  if (!cols.has("zone_days")) db.exec("ALTER TABLE scores ADD COLUMN zone_days INTEGER");
  if (!cols.has("reputable")) db.exec("ALTER TABLE scores ADD COLUMN reputable INTEGER");
  for (const c of ["range_pos", "above_low", "charter", "bounced", "bt_win10", "bt_n10", "bt_win20", "bt_n20"]) if (!cols.has(c)) db.exec(`ALTER TABLE scores ADD COLUMN ${c} REAL`);
  return db;
}

const inflight = new Map<string, Promise<unknown>>();

// Values are stored gzip-compressed (JSON is ~6x smaller), so the database fits a small hosted volume.
// Rows written by older versions are plain JSON text and are still read.
const encode = (v: unknown) => zlib.gzipSync(JSON.stringify(v));
function decode<T>(raw: string | Uint8Array): T {
  return JSON.parse(typeof raw === "string" ? raw : zlib.gunzipSync(raw).toString("utf8")) as T;
}

/** Delete cache rows that expired more than `graceDays` ago (kept that long as fallback when a source is down). */
export function purgeExpired(graceDays = 7): number {
  const r = getDb().prepare("DELETE FROM kv WHERE expires < ?").run(Date.now() - graceDays * 86400e3);
  return Number(r.changes);
}

/** Return cached JSON for key, or compute it with fn and store it for ttlSec. */
export async function cached<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  const d = getDb();
  const row = d.prepare("SELECT value, expires FROM kv WHERE key = ?").get(key) as
    | { value: string | Uint8Array; expires: number }
    | undefined;
  const now = Date.now();
  if (row && row.expires > now) return decode<T>(row.value);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const p = (async () => {
    try {
      const value = await fn();
      d.prepare("INSERT OR REPLACE INTO kv (key, value, expires) VALUES (?, ?, ?)").run(
        key,
        encode(value),
        now + ttlSec * 1000,
      );
      return value;
    } catch (e) {
      // Serve stale data rather than failing when the upstream is down.
      if (row) return decode<T>(row.value);
      throw e;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

export interface ScoreRow {
  code: string;
  floor: string;
  name: string;
  industry: string | null;
  close: number;
  change_pct: number;
  avg_value: number;
  short_score: number;
  short_signal: string;
  long_score: number;
  long_signal: string;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  /// price zone, see scoring/zone.ts (null for rows scored before zones existed)
  zone: string | null;
  zone_score: number | null;
  /// sessions in a row on the current side (bottom/top) of the zone threshold, 1 = entered today (null: older rows)
  zone_days?: number | null;
  /// 1: large, steadily profitable company (scoring/reputation.ts), 0: not, null: older rows
  reputable?: number | null;
  /// position of the close in its multi-year range, 0 = at the low (scoring/zone.ts rangeAt; null: < 2 years of history)
  range_pos?: number | null;
  /// close / multi-year low − 1
  above_low?: number | null;
  /// charter capital, VND
  charter?: number | null;
  /// 1: reversal signal at the bottom in the last sessions
  bounced?: number | null;
  /// own short-term BUY signal over ~5 years: share of signals up after 10 / 20 sessions, and how many (reputable only)
  bt_win10?: number | null; bt_n10?: number | null;
  bt_win20?: number | null; bt_n20?: number | null;
  updated_at: number;
}

export function saveScore(r: ScoreRow) {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO scores
       (code, floor, name, industry, close, change_pct, avg_value, short_score, short_signal,
        long_score, long_signal, pe, pb, roe, zone, zone_score, zone_days, reputable, range_pos, above_low, charter, bounced, bt_win10, bt_n10, bt_win20, bt_n20, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      r.code, r.floor, r.name, r.industry, r.close, r.change_pct, r.avg_value, r.short_score,
      r.short_signal, r.long_score, r.long_signal, r.pe, r.pb, r.roe, r.zone, r.zone_score, r.zone_days ?? null, r.reputable ?? null,
      r.range_pos ?? null, r.above_low ?? null, r.charter ?? null, r.bounced ?? null,
      r.bt_win10 ?? null, r.bt_n10 ?? null, r.bt_win20 ?? null, r.bt_n20 ?? null, r.updated_at,
    );
}

export function listScores(): ScoreRow[] {
  return getDb().prepare("SELECT * FROM scores").all() as unknown as ScoreRow[];
}

export function getScore(code: string): ScoreRow | undefined {
  return getDb().prepare("SELECT * FROM scores WHERE code = ?").get(code) as unknown as ScoreRow | undefined;
}

/** Close the database (tests; Windows cannot delete an open file). */
export function closeDb() {
  db?.close();
  db = null;
}

// Market-wide scan: score every listed stock and store the result in SQLite.
import { analyze } from "./analyze";
import { listScores, saveScore, type ScoreRow } from "./cache";
import { marketOpenNow } from "./market";
import { recordChanges } from "./users";
import { getStockBundle, getStockList } from "./providers";
import type { StockBundle } from "./types";
import type { Analysis } from "./analyze";

export type ScanSet = "VN30" | "HOSE" | "ALL";

export interface ScanStatus {
  running: boolean;
  set?: ScanSet;
  total: number;
  done: number;
  failed: number;
  startedAt?: number;
  finishedAt?: number;
  current?: string;
  /** stocks already fresh when this run started, and so skipped */
  skipped?: number;
}

const g = globalThis as unknown as { __scan?: ScanStatus };
export const scanStatus = (): ScanStatus => g.__scan ?? { running: false, total: 0, done: 0, failed: 0 };

export function persistScore(b: StockBundle, a: Analysis): ScoreRow {
  const row: ScoreRow = {
    code: b.info.code, floor: b.info.floor, name: b.info.shortName || b.info.companyName,
    industry: b.info.industry ?? null, close: a.close, change_pct: a.changePct, avg_value: a.avgValue20 || 0,
    short_score: a.short.score, short_signal: a.short.signal, long_score: a.long.score, long_signal: a.long.signal,
    pe: b.ratios.PRICE_TO_EARNINGS?.value ?? null, pb: b.ratios.PRICE_TO_BOOK?.value ?? null,
    roe: b.ratios.ROAE_TR_AVG5Q?.value ?? null, zone: a.zone.zone, zone_score: a.zone.extremity, zone_days: a.zoneDays,
    reputable: a.zone.reputation ? Number(a.zone.reputation.ok) : null,
    range_pos: a.zone.range?.pos ?? null, above_low: a.zone.range?.aboveLow ?? null, charter: a.zone.reputation?.charter ?? null,
    bounced: Number(a.zone.confirmed),
    bt_win10: a.backtest[0]?.buy.count ? a.backtest[0].buy.winRate : null, bt_n10: a.backtest[0]?.buy.count ?? null,
    bt_win20: a.backtest[1]?.buy.count ? a.backtest[1].buy.winRate : null, bt_n20: a.backtest[1]?.buy.count ?? null,
    updated_at: Date.now(),
  };
  saveScore(row);
  // alerts compare end-of-day states only: outside trading hours the data is the latest close
  if (!marketOpenNow()) {
    try { recordChanges(row); } catch (e) { console.error("[alerts] record", e); }
  }
  return row;
}

/**
 * Score every stock in `set`. With `skipUpdatedSince` (epoch ms), stocks already scored after that time are
 * skipped, so a scan cut short by a restart or redeploy resumes instead of starting over.
 */
export async function runScan(
  set: ScanSet,
  log: (s: string) => void = () => {},
  opts: { skipUpdatedSince?: number } = {},
): Promise<ScanStatus> {
  if (g.__scan?.running) return g.__scan;
  const list = await getStockList();
  const codes = list
    .filter((s) => set === "ALL" || (set === "HOSE" ? s.floor === "HOSE" : s.indexCode === "VN30"))
    .map((s) => s.code);
  const since = opts.skipUpdatedSince;
  const fresh = since ? new Set(listScores().filter((r) => r.updated_at >= since && r.zone != null && r.zone_days != null && r.reputable != null && r.bounced != null).map((r) => r.code)) : new Set<string>();
  const todo = codes.filter((c) => !fresh.has(c));
  const st: ScanStatus = { running: true, set, total: codes.length, done: codes.length - todo.length, skipped: codes.length - todo.length, failed: 0, startedAt: Date.now() };
  if (fresh.size) log(`resuming: ${fresh.size} already fresh, ${todo.length} to go`);
  g.__scan = st;

  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const code = todo[next++];
      st.current = code;
      try {
        const b = await getStockBundle(code, { lite: true });
        const a = b && analyze(b, { backtest: "reputable" });
        if (b && a) persistScore(b, a);
      } catch (e) {
        st.failed++;
        log(`${code}: ${String(e)}`);
      }
      st.done++;
      if (st.done % 25 === 0) log(`${st.done}/${st.total}`);
    }
  };
  try {
    await Promise.all(Array.from({ length: 4 }, worker));
  } finally {
    st.running = false;
    st.finishedAt = Date.now();
    st.current = undefined;
  }
  return st;
}

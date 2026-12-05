// Order of the "Vùng tiềm năng hằng ngày" table. Ranking by depth alone kept the same stocks on top for weeks
// (a stock can sit near its bottom for 60+ sessions), so stocks that entered their zone recently come first.
import type { ScoreRow } from "./cache";

/** In a zone for at most this many sessions: shown as new. */
export const FRESH_DAYS = 3;
/** Beyond this many sessions a stock is ranked after every more recent one. */
export const STALE_DAYS = 10;

/** 0 new, 1 a few sessions, 2 long-running. Rows scored before the streak existed count as 1. */
export const freshTier = (days: number | null | undefined) => (days == null ? 1 : days <= FRESH_DAYS ? 0 : days <= STALE_DAYS ? 1 : 2);

/** Confirmed bottoms, unconfirmed bottoms, then tops (confirmed first); within each, newest entries first, then deepest. */
export function rankZoneRows(rows: ScoreRow[]): ScoreRow[] {
  const z = (r: ScoreRow) => r.zone_score ?? 0;
  const byFresh = (a: ScoreRow, b: ScoreRow) => freshTier(a.zone_days) - freshTier(b.zone_days);
  const bottoms = rows.filter((s) => s.zone === "BUY_ZONE").sort((a, b) => byFresh(a, b) || z(a) - z(b));
  const watch = rows.filter((s) => s.zone === "NEAR_BOTTOM").sort((a, b) => byFresh(a, b) || z(a) - z(b));
  const top = (r: ScoreRow) => (r.zone === "SELL_ZONE" ? 0 : 1);
  const tops = rows.filter((s) => s.zone === "SELL_ZONE" || s.zone === "NEAR_TOP").sort((a, b) => top(a) - top(b) || byFresh(a, b) || z(b) - z(a));
  return [...bottoms, ...watch, ...tops];
}

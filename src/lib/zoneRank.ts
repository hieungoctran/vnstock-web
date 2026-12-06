// Rows and order of the "Vùng tiềm năng hằng ngày" table. Ranking by depth alone kept the same stocks on top for weeks
// (a stock can sit near its bottom for 60+ sessions), so stocks that entered their zone recently come first.
import type { ScoreRow } from "./cache";

/** In a zone for at most this many sessions: shown as new. */
export const FRESH_DAYS = 3;
/** Beyond this many sessions a stock is ranked after every more recent one. */
export const STALE_DAYS = 10;

/** 0 new, 1 a few sessions, 2 long-running. Rows scored before the streak existed count as 1. */
export const freshTier = (days: number | null | undefined) => (days == null ? 1 : days <= FRESH_DAYS ? 0 : days <= STALE_DAYS ? 1 : 2);

/**
 * Buy candidates only: confirmed bottoms (buy zone), then bottoms waiting for confirmation. Stocks near a top are left
 * out (the table is for finding what to buy). Within each group: `priority` stocks first (VN30 on the Vietnamese
 * page), then the newest entries, then the deepest.
 */
export function rankZoneRows(rows: ScoreRow[], priority: (r: ScoreRow) => boolean = () => false): ScoreRow[] {
  const z = (r: ScoreRow) => r.zone_score ?? 0;
  const order = (a: ScoreRow, b: ScoreRow) =>
    Number(priority(b)) - Number(priority(a)) || freshTier(a.zone_days) - freshTier(b.zone_days) || z(a) - z(b);
  return [
    ...rows.filter((s) => s.zone === "BUY_ZONE").sort(order),
    ...rows.filter((s) => s.zone === "NEAR_BOTTOM").sort(order),
  ];
}

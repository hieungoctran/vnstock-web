// "Bắt đáy cổ phiếu uy tín": the daily table on the home page. A pick is a reputable company (scoring/reputation.ts:
// large charter capital, profitable every year, long listed) whose price is in the cheapest part of its multi-year
// range (scoring/zone.ts rangeAt), and whose own BUY signal has worked in the past (backtest over ~5 years).
import type { ScoreRow } from "./cache";
import { CHEAP_POS } from "./scoring/zone";

/** the table keeps only the largest of the reputable companies (reputation itself starts at 3.000 tỷ) */
export const TABLE_MIN_CHARTER = 10_000e9;
/** average share of the stock's past BUY signals that were up after 10 and 20 sessions */
export const BT_MIN = 0.55;
/** fewer past signals than this (either horizon): too few to trust the rate */
export const BT_MIN_SIGNALS = 15;

export type PickGroup = "PICK" | "LOW_BT";

/** Average BUY win rate over 10 and 20 sessions; null without enough past signals. */
export function btScore(r: Pick<ScoreRow, "bt_win10" | "bt_n10" | "bt_win20" | "bt_n20">): number | null {
  if (r.bt_win10 == null || r.bt_win20 == null || (r.bt_n10 ?? 0) < BT_MIN_SIGNALS || (r.bt_n20 ?? 0) < BT_MIN_SIGNALS) return null;
  return (r.bt_win10 + r.bt_win20) / 2;
}

/** PICK: all criteria met; LOW_BT: reputable and cheap, but the backtest is weak; null: not in the table. */
export function pickGroup(r: ScoreRow): PickGroup | null {
  if (!r.reputable || r.range_pos == null || r.range_pos > CHEAP_POS || (r.charter ?? 0) < TABLE_MIN_CHARTER) return null;
  const bt = btScore(r);
  return bt != null && bt >= BT_MIN ? "PICK" : "LOW_BT";
}

/** Picks first, then the rest; within each, the stock nearest its multi-year low first. */
export function rankPicks(rows: ScoreRow[]): (ScoreRow & { group: PickGroup })[] {
  const out = rows.flatMap((r) => { const g = pickGroup(r); return g ? [{ ...r, group: g }] : []; });
  return out.sort((a, b) => Number(a.group !== "PICK") - Number(b.group !== "PICK") || (a.range_pos ?? 1) - (b.range_pos ?? 1));
}

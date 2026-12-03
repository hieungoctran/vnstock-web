// Vietnam market hours, usable on both server and client.

const VN_OFFSET_MS = 7 * 3600e3;

/** True Mon–Fri 9:00–15:06 Vietnam time (continuous sessions plus the closing auction). */
export function marketOpenNow(now = Date.now()): boolean {
  const vn = new Date(now + VN_OFFSET_MS);
  const d = vn.getUTCDay(), h = vn.getUTCHours() + vn.getUTCMinutes() / 60;
  return d >= 1 && d <= 5 && h >= 9 && h <= 15.1;
}

/** Chart timeframes: dchart resolution and how many days of history to load. */
export const TIMEFRAMES = {
  "1m": { res: "1", days: 5, label: "1 phút" },
  "15m": { res: "15", days: 60, label: "15 phút" },
  "1h": { res: "60", days: 180, label: "1 giờ" },
  D: { res: "D", days: 365 * 5, label: "Ngày" },
} as const;
export type Timeframe = keyof typeof TIMEFRAMES;
export const isTimeframe = (s: string): s is Timeframe => s in TIMEFRAMES;

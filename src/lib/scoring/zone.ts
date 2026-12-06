// Price zone: is the stock near a bottom (cheap vs. its own recent history) or near a top?
// A contrarian / mean-reversion view, shown next to the trend-following short-term score.
//
// "Extremity" runs from -100 (deeply oversold, near the bottom) to +100 (overbought, near the top).
// It looks at two horizons at once: the last ~4 weeks (RSI, Bollinger, 20-session range) and the
// last year (52-week range, distance from MA200).
import { bollinger, rsi, sma } from "../indicators";
import type { Bar, Criterion } from "../types";
import { clamp, fmt, pct } from "./common";
import type { Reputation } from "./reputation";

export type Zone = "BUY_ZONE" | "NEAR_BOTTOM" | "RISKY_BOTTOM" | "SELL_ZONE" | "NEAR_TOP" | "NEUTRAL";
export type Trend = "UP" | "DOWN" | "SIDEWAYS";

export const ZONE_LABEL: Record<Zone, string> = {
  BUY_ZONE: "Vùng mua",
  NEAR_BOTTOM: "Gần đáy",
  RISKY_BOTTOM: "Giảm sâu",
  SELL_ZONE: "Vùng bán",
  NEAR_TOP: "Gần đỉnh",
  NEUTRAL: "Trung tính",
};
export const ZONE_NOTE: Record<Zone, string> = {
  BUY_ZONE: "gần đáy, đã có tín hiệu bật lên",
  NEAR_BOTTOM: "gần đáy, chờ xác nhận đảo chiều",
  RISKY_BOTTOM: "giảm sâu nhưng cơ bản yếu, rủi ro bắt dao rơi",
  SELL_ZONE: "gần đỉnh, đã có tín hiệu quay đầu",
  NEAR_TOP: "gần đỉnh, chưa có tín hiệu quay đầu",
  NEUTRAL: "giá ở vùng giữa, chưa có lợi thế",
};

/** Extremity at or below this is "near the bottom", at or above the opposite is "near the top". */
export const ZONE_THRESHOLD = 50;
/** Bottom threshold for reputable companies (scoring/reputation.ts): a large, steadily profitable business rarely drops as far. */
export const REPUTABLE_BOTTOM = 40;

export interface ZonePrep {
  bars: Bar[];
  close: number[];
  ma5: number[];
  ma50: number[];
  ma200: number[];
  rsi14: number[];
  pctB: number[];
  hi20: number[]; lo20: number[];
  hi252: number[]; lo252: number[];
  /** highest / lowest close of the last LOW_YEARS years (NaN with less than MIN_RANGE_SESSIONS of history) */
  hiYears: number[]; loYears: number[];
}

/** "Giá tốt nhất mấy năm nay": position of the price within its range over this many years. */
export const LOW_YEARS = 3;
const SESSIONS_PER_YEAR = 250;
/** at least two years of history to speak of a multi-year low */
const MIN_RANGE_SESSIONS = 2 * SESSIONS_PER_YEAR;
/** In the lowest quarter of the multi-year range: a bottom-fishing price for a reputable company. */
export const CHEAP_POS = 0.25;

export interface YearsRange {
  years: number;
  low: number;
  high: number;
  /** 0 = at the multi-year low, 1 = at the multi-year high */
  pos: number;
  /** close / low − 1 */
  aboveLow: number;
}

export interface ZoneResult {
  zone: Zone;
  /** -100 (bottom) .. +100 (top) */
  extremity: number;
  confirmed: boolean;
  trend: Trend;
  /** what the zone means given the trend */
  advice: string;
  criteria: Criterion[];
  confirmations: string[];
  /** large, long-established, profitable company (set by analyze) */
  reputation?: Reputation;
  /** price within its multi-year range (set by analyze) */
  range?: YearsRange | null;
}

/** Rolling max/min over the last `n` values including i (monotonic deque, O(length)). */
function rolling(values: number[], n: number, max: boolean): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const dq: number[] = [];
  const better = (a: number, b: number) => (max ? a >= b : a <= b);
  for (let i = 0; i < values.length; i++) {
    while (dq.length && better(values[i], values[dq[dq.length - 1]])) dq.pop();
    dq.push(i);
    if (dq[0] <= i - n) dq.shift();
    if (i >= n - 1) out[i] = values[dq[0]];
  }
  return out;
}

export function prepareZone(bars: Bar[]): ZonePrep {
  const close = bars.map((b) => b.close);
  const high = bars.map((b) => b.high);
  const low = bars.map((b) => b.low);
  const bb = bollinger(close, 20, 2);
  return {
    bars, close,
    ma5: sma(close, 5), ma50: sma(close, 50), ma200: sma(close, 200),
    rsi14: rsi(close, 14),
    pctB: close.map((c, i) => (bb.upper[i] > bb.lower[i] ? (c - bb.lower[i]) / (bb.upper[i] - bb.lower[i]) : NaN)),
    hi20: rolling(high, 20, true), lo20: rolling(low, 20, false),
    // up to a year; younger listings use what they have (at least 120 sessions)
    hi252: rolling(high, 250, true).map((x, i) => (Number.isFinite(x) ? x : i >= 119 ? Math.max(...high.slice(0, i + 1)) : NaN)),
    lo252: rolling(low, 250, false).map((x, i) => (Number.isFinite(x) ? x : i >= 119 ? Math.min(...low.slice(0, i + 1)) : NaN)),
    ...yearsRange(close),
  };
}

/** Rolling max/min close over LOW_YEARS years; younger listings use what they have once past two years. */
function yearsRange(close: number[]): { hiYears: number[]; loYears: number[] } {
  const n = LOW_YEARS * SESSIONS_PER_YEAR;
  const hi = rolling(close, n, true), lo = rolling(close, n, false);
  let runHi = -Infinity, runLo = Infinity;
  const hiYears: number[] = [], loYears: number[] = [];
  for (let i = 0; i < close.length; i++) {
    runHi = Math.max(runHi, close[i]); runLo = Math.min(runLo, close[i]);
    const young = i + 1 < MIN_RANGE_SESSIONS;
    hiYears.push(young ? NaN : Number.isFinite(hi[i]) ? hi[i] : runHi);
    loYears.push(young ? NaN : Number.isFinite(lo[i]) ? lo[i] : runLo);
  }
  return { hiYears, loYears };
}

/** Where the close at bar i sits in its multi-year range; null without two years of history. */
export function rangeAt(p: ZonePrep, i: number): YearsRange | null {
  const hi = p.hiYears[i], lo = p.loYears[i], c = p.close[i];
  if (!Number.isFinite(hi) || !Number.isFinite(lo) || hi <= lo) return null;
  return { years: Math.min(LOW_YEARS, Math.round(Math.min(i + 1, LOW_YEARS * SESSIONS_PER_YEAR) / SESSIONS_PER_YEAR)), low: lo, high: hi, pos: (c - lo) / (hi - lo), aboveLow: c / lo - 1 };
}

/** Sessions in a row, ending at bar i, with the price in the cheapest part of its multi-year range (0 = not now). */
export function cheapStreak(p: ZonePrep, i: number, max = 250): number {
  let n = 0;
  while (n < max && i - n >= 0) { const r = rangeAt(p, i - n); if (!r || r.pos > CHEAP_POS) break; n++; }
  return n;
}

export function trendAt(p: ZonePrep, i: number): Trend {
  const c = p.close[i], m50 = p.ma50[i], m200 = p.ma200[i];
  if (!Number.isFinite(m200)) return "SIDEWAYS";
  if (c > m200 && m50 > m200) return "UP";
  if (c < m200 && m50 < m200) return "DOWN";
  return "SIDEWAYS";
}

/** Score -1..1 per criterion, weighted; positive = stretched up, negative = stretched down. */
export function extremityAt(p: ZonePrep, i: number): { score: number; criteria: Criterion[] } {
  const c: Criterion[] = [];
  const close = p.close[i];
  const add = (group: string, name: string, value: string, x: number, max: number, reason: string) =>
    c.push({ group, name, value, points: Math.round(clamp(x, -1, 1) * max), max, reason });

  const hi = p.hi252[i], lo = p.lo252[i];
  if (Number.isFinite(hi) && hi > lo) {
    const r = (close - lo) / (hi - lo);
    add("1 năm", "Vị trí trong biên 52 tuần", `${pct(r, 0)} (${fmt(lo)} – ${fmt(hi)})`, (r - 0.5) * 2, 25,
      r <= 0.15 ? "Sát đáy 52 tuần" : r >= 0.85 ? "Sát đỉnh 52 tuần" : "Ở vùng giữa biên năm");
  }
  if (Number.isFinite(p.ma200[i])) {
    const d = close / p.ma200[i] - 1;
    add("1 năm", "Lệch so với MA200", pct(d, 1), d / 0.25, 20,
      d <= -0.15 ? "Thấp hơn nhiều so với trung bình 200 phiên" : d >= 0.2 ? "Cao hơn nhiều so với trung bình 200 phiên" : "Gần trung bình dài hạn");
  }
  const r = p.rsi14[i];
  if (Number.isFinite(r)) {
    add("4 tuần", "RSI(14)", fmt(r, 1), (r - 50) / 20, 20,
      r <= 30 ? "Quá bán" : r >= 70 ? "Quá mua" : "Trung tính");
  }
  const b = p.pctB[i];
  if (Number.isFinite(b)) {
    add("4 tuần", "Bollinger %B", fmt(b, 2), (b - 0.5) * 2, 15,
      b <= 0.05 ? "Chạm/thủng dải dưới" : b >= 0.95 ? "Chạm/vượt dải trên" : "Trong dải");
  }
  const h20 = p.hi20[i], l20 = p.lo20[i];
  if (Number.isFinite(h20) && h20 > l20) {
    const x = (close - l20) / (h20 - l20);
    add("4 tuần", "Vị trí trong biên 20 phiên", `${pct(x, 0)} (${fmt(l20)} – ${fmt(h20)})`, (x - 0.5) * 2, 20,
      x <= 0.15 ? "Sát đáy 20 phiên" : x >= 0.85 ? "Sát đỉnh 20 phiên" : "Giữa biên 20 phiên");
  }
  const avail = c.reduce((a, x) => a + x.max, 0);
  const raw = c.reduce((a, x) => a + x.points, 0);
  return { score: avail >= 60 ? Math.round((raw / avail) * 100) : 0, criteria: c };
}

/**
 * Consecutive sessions, ending at bar i, that the stock has been on the same side (bottom or top) beyond the zone
 * threshold: 1 = entered today. 0 when bar i is not in a zone. Capped at `max`.
 */
export function zoneStreak(p: ZonePrep, i: number, max = 250, bottom = ZONE_THRESHOLD): number {
  const side = (k: number) => { const s = extremityAt(p, k).score; return s <= -bottom ? -1 : s >= ZONE_THRESHOLD ? 1 : 0; };
  const s0 = side(i);
  if (!s0) return 0;
  let n = 1;
  while (n < max && i - n >= 0 && side(i - n) === s0) n++;
  return n;
}

/** Reversal evidence in the last 3 sessions. dir 1 = turning up from a bottom, -1 = turning down from a top. */
export function confirmationsAt(p: ZonePrep, i: number, dir: 1 | -1): string[] {
  const out: string[] = [];
  const c = p.close, r = p.rsi14;
  for (let k = 0; k < 3; k++) {
    const j = i - k;
    if (dir === 1 && r[j - 1] < 30 && r[j] >= 30) { out.push("RSI vừa vượt lên trên 30"); break; }
    if (dir === -1 && r[j - 1] > 70 && r[j] <= 70) { out.push("RSI vừa rơi xuống dưới 70"); break; }
  }
  if (dir === 1 && c[i] > p.ma5[i] && c[i] > c[i - 1] && c[i - 1] > c[i - 2]) out.push("2 phiên tăng liên tiếp, giá lên trên MA5");
  if (dir === -1 && c[i] < p.ma5[i] && c[i] < c[i - 1] && c[i - 1] < c[i - 2]) out.push("2 phiên giảm liên tiếp, giá xuống dưới MA5");
  const vAvg = p.bars.slice(Math.max(0, i - 20), i).reduce((a, x) => a + x.volume, 0) / Math.min(20, i);
  if (vAvg > 0 && p.bars[i].volume >= 1.5 * vAvg) {
    if (dir === 1 && c[i] > c[i - 1] * 1.02) out.push("Phiên tăng > 2% với khối lượng lớn");
    if (dir === -1 && c[i] < c[i - 1] * 0.98) out.push("Phiên giảm > 2% với khối lượng lớn");
  }
  return out;
}

const ADVICE: Record<Trend, Partial<Record<Zone, string>>> = {
  UP: {
    BUY_ZONE: "Điều chỉnh trong xu hướng tăng và đã bật lên: thường là điểm mua tốt nhất.",
    NEAR_BOTTOM: "Điều chỉnh trong xu hướng tăng: theo dõi để mua khi có tín hiệu bật lên.",
    NEAR_TOP: "Xu hướng tăng mạnh nhưng giá đã cao: không nên mua đuổi, người đang có lãi có thể giữ.",
    SELL_ZONE: "Giá cao và bắt đầu quay đầu: cân nhắc chốt lời một phần.",
  },
  DOWN: {
    BUY_ZONE: "Bật lên trong xu hướng giảm: có thể chỉ là hồi kỹ thuật, chỉ nên mua thăm dò với cắt lỗ chặt.",
    NEAR_BOTTOM: "Đang giảm và chưa có dấu hiệu dừng: tránh bắt dao rơi, chờ xác nhận.",
    NEAR_TOP: "Hồi lên trong xu hướng giảm: thường là cơ hội bán hơn là mua.",
    SELL_ZONE: "Hồi lên rồi quay đầu trong xu hướng giảm: cơ hội bán / giảm tỷ trọng.",
  },
  SIDEWAYS: {
    BUY_ZONE: "Gần đáy biên đi ngang và đã bật lên: có thể mua với mục tiêu ở cạnh trên của biên.",
    NEAR_BOTTOM: "Gần đáy biên đi ngang: chờ tín hiệu bật lên.",
    NEAR_TOP: "Gần đỉnh biên đi ngang: không nên mua mới.",
    SELL_ZONE: "Gần đỉnh biên đi ngang và đã quay đầu: cân nhắc bán.",
  },
};

/**
 * Zone at bar i. `longScore` (fundamental score, optional) screens out deep drops in weak businesses:
 * below `minLongScore` a bottom is reported as RISKY_BOTTOM instead of a buy zone.
 */
export function zoneAt(p: ZonePrep, i: number, longScore?: number | null, minLongScore = 0, bottom = ZONE_THRESHOLD): ZoneResult {
  const { score, criteria } = extremityAt(p, i);
  const trend = trendAt(p, i);
  let zone: Zone = "NEUTRAL", confirmations: string[] = [];
  if (score <= -bottom) {
    confirmations = confirmationsAt(p, i, 1);
    if (longScore != null && longScore < minLongScore) zone = "RISKY_BOTTOM";
    else zone = confirmations.length ? "BUY_ZONE" : "NEAR_BOTTOM";
  } else if (score >= ZONE_THRESHOLD) {
    confirmations = confirmationsAt(p, i, -1);
    zone = confirmations.length ? "SELL_ZONE" : "NEAR_TOP";
  }
  const advice = zone === "NEUTRAL" ? "Giá chưa ở vùng đáy hay đỉnh rõ ràng: đứng ngoài hoặc giữ nguyên vị thế."
    : zone === "RISKY_BOTTOM" ? "Giá giảm sâu nhưng điểm cơ bản dài hạn âm: rẻ có thể còn rẻ hơn, không khuyến khích bắt đáy."
    : ADVICE[trend][zone] ?? "";
  return { zone, extremity: score, confirmed: confirmations.length > 0, trend, advice, criteria, confirmations };
}

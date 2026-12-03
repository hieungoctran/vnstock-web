// Short-term (1–4 weeks) technical score.
import { atr, bollinger, highest, lowest, macd, rsi, sma } from "../indicators";
import type { Bar, Criterion, FlowDay, ScoreResult, TradePlan } from "../types";
import { clamp, dateOf, finalize, fmt, pct } from "./common";

export interface ShortPrep {
  bars: Bar[];
  close: number[];
  high: number[];
  low: number[];
  ma20: number[];
  ma50: number[];
  rsi14: number[];
  macdHist: number[];
  bbUpper: number[];
  bbLower: number[];
  bbWidth: number[];
  volAvg20: number[];
  valueAvg20: number[]; // traded value, VND
  atr14: number[];
  foreignNet: (number | undefined)[]; // net value VND, aligned to bars
}

export function prepareShort(bars: Bar[], foreign: FlowDay[] = []): ShortPrep {
  const close = bars.map((b) => b.close);
  const high = bars.map((b) => b.high);
  const low = bars.map((b) => b.low);
  const vol = bars.map((b) => b.volume);
  const bb = bollinger(close, 20, 2);
  const fMap = new Map(foreign.map((f) => [f.date, f.netVal]));
  // dchart prices are in thousand VND
  const value = bars.map((b) => b.close * 1000 * b.volume);
  return {
    bars, close, high, low,
    ma20: sma(close, 20), ma50: sma(close, 50),
    rsi14: rsi(close, 14),
    macdHist: macd(close).hist,
    bbUpper: bb.upper, bbLower: bb.lower, bbWidth: bb.width,
    volAvg20: sma(vol, 20), valueAvg20: sma(value, 20),
    atr14: atr(high, low, close, 14),
    foreignNet: bars.map((b) => fMap.get(dateOf(b.time))),
  };
}

export function scoreShortAt(p: ShortPrep, i: number): ScoreResult {
  const c: Criterion[] = [];
  const close = p.close[i];

  // 1. Trend (25)
  if (Number.isFinite(p.ma20[i]) && Number.isFinite(p.ma50[i])) {
    const above20 = close > p.ma20[i];
    c.push({ group: "Xu hướng", name: "Giá so với MA20", value: `${fmt(close)} / ${fmt(p.ma20[i])}`,
      points: above20 ? 8 : -8, max: 8, reason: above20 ? "Giá nằm trên MA20: xu hướng ngắn hạn tích cực" : "Giá dưới MA20: xu hướng ngắn hạn yếu" });
    const above50 = close > p.ma50[i];
    c.push({ group: "Xu hướng", name: "Giá so với MA50", value: `${fmt(close)} / ${fmt(p.ma50[i])}`,
      points: above50 ? 8 : -8, max: 8, reason: above50 ? "Giá trên MA50: xu hướng trung hạn hỗ trợ" : "Giá dưới MA50: xu hướng trung hạn giảm" });
    const prev = p.ma20[i - 5];
    if (Number.isFinite(prev)) {
      const slope = (p.ma20[i] - prev) / prev;
      const pts = Math.round(clamp(slope / 0.03, -1, 1) * 9);
      c.push({ group: "Xu hướng", name: "Độ dốc MA20 (5 phiên)", value: pct(slope, 2), points: pts, max: 9,
        reason: slope > 0 ? "MA20 đang dốc lên" : "MA20 đang dốc xuống" });
    }
  }

  // 2. RSI (15)
  const r = p.rsi14[i];
  if (Number.isFinite(r)) {
    let pts = 0, reason = "";
    if (r >= 75) { pts = -5; reason = "Quá mua (RSI ≥ 75): dễ điều chỉnh"; }
    else if (r >= 55) { pts = 15; reason = "RSI 55–75: động lượng tăng tốt"; }
    else if (r >= 45) { pts = 0; reason = "RSI trung tính"; }
    else if (r > 30) { pts = -15; reason = "RSI 30–45: động lượng yếu"; }
    else { pts = 5; reason = "Quá bán (RSI ≤ 30): có thể hồi kỹ thuật"; }
    c.push({ group: "Động lượng", name: "RSI(14)", value: fmt(r, 1), points: pts, max: 15, reason });
  }

  // 3. MACD histogram (15)
  const h = p.macdHist[i], hPrev = p.macdHist[i - 1];
  if (Number.isFinite(h) && Number.isFinite(hPrev)) {
    let crossUp = false, crossDown = false;
    for (let k = 0; k < 3; k++) {
      const a = p.macdHist[i - k - 1], b = p.macdHist[i - k];
      if (a <= 0 && b > 0) crossUp = true;
      if (a >= 0 && b < 0) crossDown = true;
    }
    let pts: number, reason: string;
    if (crossUp && h > 0) { pts = 15; reason = "MACD vừa cắt lên đường tín hiệu"; }
    else if (crossDown && h < 0) { pts = -15; reason = "MACD vừa cắt xuống đường tín hiệu"; }
    else if (h > 0 && h >= hPrev) { pts = 12; reason = "MACD dương và đang mở rộng"; }
    else if (h > 0) { pts = 4; reason = "MACD dương nhưng đang thu hẹp"; }
    else if (h < 0 && h > hPrev) { pts = -4; reason = "MACD âm nhưng đang thu hẹp"; }
    else { pts = -12; reason = "MACD âm và đang mở rộng"; }
    c.push({ group: "Động lượng", name: "MACD histogram", value: fmt(h, 3), points: pts, max: 15, reason });
  }

  // 4. Bollinger (10)
  const up = p.bbUpper[i], lo = p.bbLower[i];
  if (Number.isFinite(up) && up > lo) {
    const b = (close - lo) / (up - lo);
    const expanding = p.bbWidth[i] > p.bbWidth[i - 5];
    let pts = Math.round(clamp((b - 0.5) * 2, -1, 1) * 6);
    if (b > 0.8 && expanding) pts = 10;
    if (b < 0.2 && expanding) pts = -10;
    c.push({ group: "Biến động", name: "Vị trí trong dải Bollinger (%B)", value: fmt(b, 2), points: pts, max: 10,
      reason: b > 0.8 ? (expanding ? "Giá bám dải trên, dải mở rộng: lực tăng mạnh" : "Giá gần dải trên")
        : b < 0.2 ? (expanding ? "Giá bám dải dưới, dải mở rộng: lực bán mạnh" : "Giá gần dải dưới")
        : "Giá ở vùng giữa dải" });
  }

  // 5. Volume confirmation (15): strongest of the last 3 sessions
  if (Number.isFinite(p.volAvg20[i - 1])) {
    let best = 0, bestRatio = 0;
    for (let k = 0; k < 3; k++) {
      const j = i - k;
      const ratio = p.bars[j].volume / p.volAvg20[j - 1];
      if (ratio < 1.5) continue;
      const dir = p.close[j] > p.close[j - 1] ? 1 : p.close[j] < p.close[j - 1] ? -1 : 0;
      if (dir !== 0 && ratio > bestRatio) { bestRatio = ratio; best = dir; }
    }
    const pts = best * 15;
    c.push({ group: "Khối lượng", name: "Khối lượng đột biến (3 phiên)", value: bestRatio ? `${fmt(bestRatio, 1)}× TB20` : "Bình thường",
      points: pts, max: 15,
      reason: best > 0 ? "Phiên tăng có khối lượng lớn: dòng tiền vào" : best < 0 ? "Phiên giảm có khối lượng lớn: áp lực bán" : "Không có phiên khối lượng đột biến" });
  }

  // 6. 20-session breakout (10)
  if (i >= 21) {
    const hh = highest(p.high, 20, i);
    const ll = lowest(p.low, 20, i);
    const pts = close > hh ? 10 : close < ll ? -10 : 0;
    c.push({ group: "Giá", name: "Biên 20 phiên", value: `${fmt(ll)} – ${fmt(hh)}`, points: pts, max: 10,
      reason: pts > 0 ? "Vượt đỉnh 20 phiên (breakout)" : pts < 0 ? "Thủng đáy 20 phiên (breakdown)" : "Đang trong biên 20 phiên" });
  }

  // 7. Foreign net flow last 10 sessions (10)
  const f = p.foreignNet.slice(Math.max(0, i - 9), i + 1);
  if (f.filter((x) => x !== undefined).length >= 5 && p.valueAvg20[i] > 0) {
    const net = f.reduce<number>((a, x) => a + (x ?? 0), 0);
    const ratio = net / (p.valueAvg20[i] * 10);
    const pts = Math.round(clamp(ratio / 0.05, -1, 1) * 10);
    c.push({ group: "Dòng tiền", name: "Khối ngoại ròng 10 phiên", value: `${fmt(net / 1e9, 1)} tỷ (${pct(ratio)} GTGD)`,
      points: pts, max: 10, reason: net > 0 ? "Khối ngoại mua ròng" : net < 0 ? "Khối ngoại bán ròng" : "Khối ngoại cân bằng" });
  }

  return finalize(c);
}

export function tradePlan(p: ShortPrep, i = p.close.length - 1): TradePlan | null {
  const a = p.atr14[i], c = p.close[i];
  if (!Number.isFinite(a)) return null;
  return { entryLow: c - 0.5 * a, entryHigh: c, stopLoss: c - 2 * a, target: c + 4 * a, atr: a };
}

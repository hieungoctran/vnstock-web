import { backtestShort } from "./backtest";
import { scoreLong } from "./scoring/long";
import { prepareShort, scoreShortAt, tradePlan } from "./scoring/short";
import { reputation } from "./scoring/reputation";
import { prepareZone, REPUTABLE_BOTTOM, ZONE_THRESHOLD, zoneAt, zoneStreak, type ZoneResult } from "./scoring/zone";
import type { BacktestStats, ScoreResult, StockBundle, TradePlan } from "./types";

export interface Analysis {
  short: ScoreResult;
  long: ScoreResult;
  /** bottom / top / neutral price zone (mean reversion), next to the trend-following scores */
  zone: ZoneResult;
  /** sessions in a row on the current zone side, 1 = entered today, 0 = not in a zone */
  zoneDays: number;
  plan: TradePlan | null;
  backtest: BacktestStats[];
  close: number;
  changePct: number;
  avgValue20: number; // VND
  shortHistory: { time: number; score: number }[];
}

export function analyze(b: StockBundle, opts: { backtest?: boolean } = {}): Analysis | null {
  if (b.bars.length < 60) return null;
  const p = prepareShort(b.bars, b.foreign);
  const i = b.bars.length - 1;
  const short = scoreShortAt(p, i);
  const shortHistory: { time: number; score: number }[] = [];
  if (opts.backtest) for (let k = Math.max(60, i - 250); k <= i; k++) shortHistory.push({ time: b.bars[k].time, score: scoreShortAt(p, k).score });
  const long = scoreLong(b);
  const zp = prepareZone(b.bars);
  const rep = reputation(b);
  // reputable companies: near the bottom from −40 (instead of −50), a deep drop is a normal bottom even when recent
  // results pulled the long-term score below zero, and being near the bottom is already a buy zone (no need to wait
  // for a bounce): a large, steadily profitable company at a low price is a chance to accumulate
  const bottom = rep.ok ? REPUTABLE_BOTTOM : ZONE_THRESHOLD;
  const zone = zoneAt(zp, i, long.coverage >= 0.3 && !rep.ok ? long.score : null, 0, bottom);
  zone.reputation = rep;
  if (rep.ok && zone.zone === "NEAR_BOTTOM") {
    zone.zone = "BUY_ZONE";
    zone.advice = "Công ty uy tín đang ở vùng giá thấp: vùng mua để gom dần từng phần (chia 2–3 lần). Giá chưa có tín hiệu bật lên nên có thể còn giảm thêm; mua tiếp khi giá bật lên.";
  }
  if (rep.ok && long.score < 0 && zone.zone === "BUY_ZONE")
    zone.advice += " Lưu ý: kết quả kinh doanh gần đây kém đi (điểm dài hạn âm), không mua hết một lần.";
  return {
    short,
    long,
    zone,
    zoneDays: zone.zone === "NEUTRAL" ? 0 : zoneStreak(zp, i, 250, bottom),
    plan: tradePlan(p, i),
    backtest: opts.backtest ? [backtestShort(p, 10), backtestShort(p, 20)] : [],
    close: p.close[i],
    changePct: i > 0 ? p.close[i] / p.close[i - 1] - 1 : 0,
    avgValue20: p.valueAvg20[i],
    shortHistory,
  };
}

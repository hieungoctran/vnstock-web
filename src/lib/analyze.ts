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
  // reputable companies count as near the bottom earlier (−40 instead of −50), and a deep drop in one is a normal
  // bottom (buy zone once it bounces) even when recent results pulled the long-term score below zero
  const bottom = rep.ok ? REPUTABLE_BOTTOM : ZONE_THRESHOLD;
  const zone = zoneAt(zp, i, long.coverage >= 0.3 && !rep.ok ? long.score : null, 0, bottom);
  zone.reputation = rep;
  // a reputable company near its bottom is a chance to accumulate, not a falling knife to avoid
  if (rep.ok && zone.zone === "NEAR_BOTTOM")
    zone.advice = "Công ty uy tín đang ở vùng giá thấp: có thể gom dần từng phần (chia 2–3 lần), giữ phần lớn vốn để mua thêm khi giá có tín hiệu bật lên (lúc đó mã chuyển sang Vùng mua).";
  if (rep.ok && long.score < 0 && (zone.zone === "BUY_ZONE" || zone.zone === "NEAR_BOTTOM"))
    zone.advice += " Lưu ý: kết quả kinh doanh gần đây kém đi (điểm dài hạn âm), không mua hết một lần và chấp nhận giá có thể giảm thêm.";
  if (zone.zone === "RISKY_BOTTOM" && zone.reputation.ok)
    zone.advice = "Giá giảm sâu, kết quả kinh doanh gần đây kém đi, nhưng đây là doanh nghiệp lớn, có lãi đều: có thể cân nhắc gom dần từng phần, không mua hết một lần và chấp nhận giá còn giảm thêm.";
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

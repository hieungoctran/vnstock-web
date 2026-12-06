import { backtestShort } from "./backtest";
import { scoreLong } from "./scoring/long";
import { prepareShort, scoreShortAt, tradePlan } from "./scoring/short";
import { reputation } from "./scoring/reputation";
import { CHEAP_POS, cheapStreak, prepareZone, rangeAt, zoneAt, zoneStreak, type ZoneResult } from "./scoring/zone";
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

/** backtest: true = always (stock page), "reputable" = only for reputable companies (the scan: bottom-fishing table). */
export function analyze(b: StockBundle, opts: { backtest?: boolean | "reputable" } = {}): Analysis | null {
  if (b.bars.length < 60) return null;
  const p = prepareShort(b.bars, b.foreign);
  const i = b.bars.length - 1;
  const short = scoreShortAt(p, i);
  const shortHistory: { time: number; score: number }[] = [];
  if (opts.backtest) for (let k = Math.max(60, i - 250); k <= i; k++) shortHistory.push({ time: b.bars[k].time, score: scoreShortAt(p, k).score });
  const long = scoreLong(b);
  const zp = prepareZone(b.bars);
  const rep = reputation(b);
  const range = rangeAt(zp, i);
  // bottom fishing: a reputable company (large charter capital, profitable every year, long listed) whose price is in
  // the cheapest quarter of its range over the last years is a buy zone, whether or not it has bounced yet
  const cheap = rep.ok && range != null && range.pos <= CHEAP_POS;
  const zone = zoneAt(zp, i, long.coverage >= 0.3 && !rep.ok ? long.score : null);
  zone.reputation = rep;
  zone.range = range;
  if (cheap) {
    zone.zone = "BUY_ZONE";
    zone.advice = `Công ty uy tín, giá đang ở vùng thấp nhất ${range.years} năm (cách đáy ${(range.aboveLow * 100).toFixed(0)}%): vùng bắt đáy, gom dần từng phần (chia 2–3 lần). `
      + (zone.confirmed ? "Giá đã có tín hiệu bật lên." : "Giá chưa có tín hiệu bật lên nên có thể còn giảm thêm; mua tiếp khi giá bật lên.");
    if (long.score < 0) zone.advice += " Lưu ý: kết quả kinh doanh gần đây kém đi (điểm dài hạn âm), không mua hết một lần.";
  } else if (rep.ok && range && (zone.zone === "NEAR_BOTTOM" || zone.zone === "BUY_ZONE" || zone.zone === "RISKY_BOTTOM")) {
    zone.advice += ` Giá vẫn ở ${(range.pos * 100).toFixed(0)}% biên ${range.years} năm, chưa phải vùng thấp nhất mấy năm nay.`;
  }
  return {
    short,
    long,
    zone,
    zoneDays: cheap ? cheapStreak(zp, i) : zone.zone === "NEUTRAL" ? 0 : zoneStreak(zp, i, 250),
    plan: tradePlan(p, i),
    backtest: opts.backtest === true || (opts.backtest === "reputable" && rep.ok) ? [backtestShort(p, 10), backtestShort(p, 20)] : [],
    close: p.close[i],
    changePct: i > 0 ? p.close[i] / p.close[i - 1] - 1 : 0,
    avgValue20: p.valueAvg20[i],
    shortHistory,
  };
}

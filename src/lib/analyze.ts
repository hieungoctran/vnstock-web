import { backtestShort } from "./backtest";
import { scoreLong } from "./scoring/long";
import { prepareShort, scoreShortAt, tradePlan } from "./scoring/short";
import type { BacktestStats, ScoreResult, StockBundle, TradePlan } from "./types";

export interface Analysis {
  short: ScoreResult;
  long: ScoreResult;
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
  return {
    short,
    long: scoreLong(b),
    plan: tradePlan(p, i),
    backtest: opts.backtest ? [backtestShort(p, 10), backtestShort(p, 20)] : [],
    close: p.close[i],
    changePct: i > 0 ? p.close[i] / p.close[i - 1] - 1 : 0,
    avgValue20: p.valueAvg20[i],
    shortHistory,
  };
}

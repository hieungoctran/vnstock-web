// Replays the short-term score over history and measures forward returns.
import type { BacktestStats } from "./types";
import { scoreShortAt, type ShortPrep } from "./scoring/short";

export function backtestShort(p: ShortPrep, horizon: number, warmup = 60): BacktestStats {
  const buy: number[] = [], sell: number[] = [], all: number[] = [];
  const n = p.close.length;
  let lastBuy = -Infinity, lastSell = -Infinity;
  for (let i = warmup; i < n - horizon; i++) {
    const ret = p.close[i + horizon] / p.close[i] - 1;
    all.push(ret);
    const { signal } = scoreShortAt(p, i);
    // count a new signal only after the previous one's holding period ended
    if (signal === "BUY" && i - lastBuy >= horizon) { buy.push(ret); lastBuy = i; }
    if (signal === "SELL" && i - lastSell >= horizon) { sell.push(ret); lastSell = i; }
  }
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  return {
    horizon,
    buy: { count: buy.length, winRate: buy.length ? buy.filter((r) => r > 0).length / buy.length : 0, avgReturn: avg(buy) },
    sell: { count: sell.length, winRate: sell.length ? sell.filter((r) => r < 0).length / sell.length : 0, avgReturn: avg(sell) },
    baseline: { avgReturn: avg(all) },
  };
}

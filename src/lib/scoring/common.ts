import type { Criterion, ScoreResult, Signal } from "../types";

export const BUY_THRESHOLD = 40;
export const SELL_THRESHOLD = -40;

export function toSignal(score: number): Signal {
  if (score >= BUY_THRESHOLD) return "BUY";
  if (score <= SELL_THRESHOLD) return "SELL";
  return "HOLD";
}

/**
 * Combine criteria into a -100..100 score. Criteria without data are left out and
 * the rest are rescaled, so a stock with missing data is not pushed toward HOLD.
 */
export function finalize(criteria: Criterion[], totalMax = 100): ScoreResult {
  const available = criteria.reduce((a, c) => a + c.max, 0);
  const raw = criteria.reduce((a, c) => a + c.points, 0);
  const score = available > 0 ? Math.max(-100, Math.min(100, (raw / available) * 100)) : 0;
  const rounded = Math.round(score);
  return { score: rounded, signal: toSignal(rounded), criteria, coverage: available / totalMax };
}

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
export const fmt = (x: number, digits = 2) =>
  Number.isFinite(x) ? x.toLocaleString("vi-VN", { maximumFractionDigits: digits }) : "—";

export function dateOf(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

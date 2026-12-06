// "Công ty uy tín": a large, long-established business that makes a profit every year. A drop to a multi-year low in
// such a stock is the bottom worth buying; the same drop in a small or loss-making company is a falling knife.
import type { StockBundle } from "../types";

/** Vietnamese stocks: charter capital (outstanding shares × 10.000đ par) at or above this. */
export const MIN_CHARTER = 3_000e9;
/** Vietnamese stocks: every one of the last this many fiscal years profitable. */
export const PROFIT_YEARS = 5;
/** Vietnamese stocks: years since listing. */
export const MIN_LISTED_YEARS = 5;
/** Par value of a Vietnamese share. */
export const PAR = 10_000;

/** US stocks (no charter capital / annual data): market cap, quarters of profit, years listed. */
export const BIG_CAP = 10_000e9;
export const PROFIT_QUARTERS = 8;
export const US_MIN_LISTED_YEARS = 3;

export interface Reputation {
  ok: boolean;
  /** one line per criterion, ✓ or ✗, in Vietnamese */
  reasons: string[];
  /** charter capital, VND (Vietnamese stocks with share data) */
  charter?: number;
}

type In = Pick<StockBundle, "info" | "ratios" | "financials" | "annualProfit">;
const ty = (v: number) => `${Math.round(v / 1e9).toLocaleString("vi-VN")} tỷ`;
const isVn = (b: In) => ["HOSE", "HNX", "UPCOM"].includes(b.info.floor);

function listedYears(b: In, now: number): number | null {
  const listed = b.info.listedDate ? Date.parse(b.info.listedDate) : NaN;
  return Number.isFinite(listed) ? (now - listed) / (365.25 * 86400e3) : null;
}

function seasoned(b: In, now: number, min: number, reasons: string[]): boolean {
  const years = listedYears(b, now);
  // unknown listing date: not held against the stock
  if (years == null) return true;
  const ok = years >= min;
  reasons.push(ok ? `✓ Niêm yết ${Math.floor(years)} năm` : `✗ Mới niêm yết ${years < 1 ? "chưa tới 1 năm" : `${Math.floor(years)} năm`} (cần ≥ ${min} năm)`);
  return ok;
}

export function reputation(b: In, now = Date.now()): Reputation {
  return isVn(b) ? vnReputation(b, now) : usReputation(b, now);
}

/** Vốn điều lệ ≥ 3.000 tỷ, có lãi cả 5 năm tài chính gần nhất và 4 quý gần nhất, niêm yết ≥ 5 năm. */
function vnReputation(b: In, now: number): Reputation {
  const reasons: string[] = [];
  // 1. charter capital
  const shares = b.ratios.OUTSTANDING_SHARES?.value;
  const charter = shares != null && shares > 0 ? shares * PAR : undefined;
  const big = charter != null && charter >= MIN_CHARTER;
  reasons.push(charter == null ? "✗ Chưa có dữ liệu vốn điều lệ"
    : big ? `✓ Vốn điều lệ lớn (${ty(charter)})` : `✗ Vốn điều lệ nhỏ (${ty(charter)} < ${ty(MIN_CHARTER)})`);
  // 2. a profit every year, and still profitable over the last four quarters
  const years = (b.annualProfit ?? []).slice(-PROFIT_YEARS);
  const lossYears = years.filter((y) => y.value <= 0).map((y) => y.year);
  const q = b.financials.map((x) => x.items["23000"]).filter((v): v is number => typeof v === "number").slice(-4);
  const ttm = q.length === 4 ? q.reduce((a, v) => a + v, 0) : null;
  const profitable = years.length >= PROFIT_YEARS - 1 && lossYears.length === 0 && (ttm == null || ttm > 0);
  reasons.push(years.length < PROFIT_YEARS - 1 ? "✗ Chưa đủ dữ liệu lợi nhuận các năm để đánh giá"
    : lossYears.length ? `✗ Lỗ năm ${lossYears.join(", ")}`
    : ttm != null && ttm <= 0 ? `✓ Có lãi ${years.length} năm (${years[0].year}–${years.at(-1)!.year}), ✗ nhưng 4 quý gần nhất lỗ`
    : `✓ Có lãi cả ${years.length} năm gần nhất (${years[0].year}–${years.at(-1)!.year})${ttm != null ? " và 4 quý gần nhất" : ""}`);
  // 3. a long track record on the exchange
  const old = seasoned(b, now, MIN_LISTED_YEARS, reasons);
  return { ok: big && profitable && old, reasons, charter };
}

/** S&P 500 or market cap ≥ 10.000 tỷ, có lãi 8 quý liền, niêm yết ≥ 3 năm. */
function usReputation(b: In, now: number): Reputation {
  const reasons: string[] = [];
  const idx = b.info.indexCode;
  const cap = b.ratios.MARKETCAP?.value;
  const big = idx === "VN30" || idx === "S&P 500" || (cap != null && cap >= BIG_CAP);
  reasons.push(big
    ? `✓ Doanh nghiệp lớn${idx === "VN30" || idx === "S&P 500" ? ` (thuộc ${idx})` : ` (vốn hóa ${ty(cap!)})`}`
    : `✗ Vốn hóa nhỏ${cap != null ? ` (${ty(cap)} < ${ty(BIG_CAP)})` : " hoặc chưa có dữ liệu"}`);
  const np = b.financials.map((q) => q.items["23000"]).filter((v): v is number => typeof v === "number").slice(-PROFIT_QUARTERS);
  const losses = np.filter((v) => v <= 0).length;
  const profitable = np.length >= PROFIT_QUARTERS - 2 && losses === 0;
  reasons.push(profitable ? `✓ Có lãi liên tục ${np.length} quý gần nhất`
    : np.length < PROFIT_QUARTERS - 2 ? "✗ Chưa đủ dữ liệu lợi nhuận để đánh giá" : `✗ Có ${losses} quý lỗ trong ${np.length} quý gần nhất`);
  const old = seasoned(b, now, US_MIN_LISTED_YEARS, reasons);
  return { ok: big && profitable && old, reasons };
}

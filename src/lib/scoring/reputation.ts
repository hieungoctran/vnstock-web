// "Công ty uy tín": a large, established business that has stayed profitable. A deep drop in such a stock is something a
// beginner can consider buying gradually; the same drop in a small or loss-making company is a falling knife.
import type { StockBundle } from "../types";

/** Market cap (VND) above which a Vietnamese company counts as large without being in VN30. */
export const BIG_CAP = 10_000e9;
/** Quarters of parent net profit that must all be positive. */
export const PROFIT_QUARTERS = 8;
/** Years since listing. */
export const MIN_LISTED_YEARS = 3;

export interface Reputation {
  ok: boolean;
  /** one line per criterion, ✓ or ✗, in Vietnamese */
  reasons: string[];
}

export function reputation(b: Pick<StockBundle, "info" | "ratios" | "financials">, now = Date.now()): Reputation {
  const reasons: string[] = [];
  // 1. size: in the large-cap basket, or a big market cap
  const idx = b.info.indexCode;
  const cap = b.ratios.MARKETCAP?.value;
  const big = idx === "VN30" || idx === "S&P 500" || (cap != null && cap >= BIG_CAP);
  reasons.push(big
    ? `✓ Doanh nghiệp lớn${idx === "VN30" || idx === "S&P 500" ? ` (thuộc ${idx})` : ` (vốn hóa ${Math.round(cap! / 1e9).toLocaleString("vi-VN")} tỷ)`}`
    : `✗ Vốn hóa nhỏ${cap != null ? ` (${Math.round(cap / 1e9).toLocaleString("vi-VN")} tỷ < ${BIG_CAP / 1e9 / 1000}.000 tỷ)` : " hoặc chưa có dữ liệu"}`);
  // 2. profitable every quarter for two years
  const np = b.financials.map((q) => q.items["23000"]).filter((v): v is number => typeof v === "number").slice(-PROFIT_QUARTERS);
  const losses = np.filter((v) => v <= 0).length;
  const profitable = np.length >= PROFIT_QUARTERS - 2 && losses === 0;
  reasons.push(profitable ? `✓ Có lãi liên tục ${np.length} quý gần nhất`
    : np.length < PROFIT_QUARTERS - 2 ? "✗ Chưa đủ dữ liệu lợi nhuận để đánh giá" : `✗ Có ${losses} quý lỗ trong ${np.length} quý gần nhất`);
  // 3. a track record on the exchange (unknown listing date: not held against the stock)
  const listed = b.info.listedDate ? Date.parse(b.info.listedDate) : NaN;
  const years = Number.isFinite(listed) ? (now - listed) / (365.25 * 86400e3) : null;
  const seasoned = years == null || years >= MIN_LISTED_YEARS;
  if (years != null) reasons.push(seasoned ? `✓ Niêm yết ${Math.floor(years)} năm` : `✗ Mới niêm yết ${years < 1 ? "chưa tới 1 năm" : `${Math.floor(years)} năm`}`);
  return { ok: big && profitable && seasoned, reasons };
}

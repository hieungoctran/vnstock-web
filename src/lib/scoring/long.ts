// Long-term (6–12+ months) score: valuation, quality, growth, long trend, dividend.
import { median, sma } from "../indicators";
import type { Criterion, ScoreResult, StockBundle } from "../types";
import { clamp, finalize, fmt, pct } from "./common";

function valuationPoints(ratio: number, max: number): number {
  if (ratio < 0.8) return max;
  if (ratio < 0.95) return Math.round(max * 0.5);
  if (ratio < 1.1) return 0;
  if (ratio < 1.3) return -Math.round(max * 0.5);
  return -max;
}

/** Sum of the last 4 quarters ending at index `end` (inclusive). */
function ttm(values: (number | undefined)[], end: number): number | undefined {
  if (end < 3) return undefined;
  const w = values.slice(end - 3, end + 1);
  return w.every((v) => v !== undefined) ? (w as number[]).reduce((a, b) => a + b, 0) : undefined;
}

export function isBank(b: Pick<StockBundle, "info">) {
  return (b.info.industry ?? "").toLowerCase().includes("ngân hàng");
}

export function scoreLong(b: StockBundle): ScoreResult {
  const c: Criterion[] = [];
  const R = (k: string) => b.ratios[k]?.value;

  // 1. P/E vs own 5-year median (15)
  const pe = R("PRICE_TO_EARNINGS");
  if (pe !== undefined) {
    if (pe <= 0) {
      c.push({ group: "Định giá", name: "P/E so với lịch sử 5 năm", value: fmt(pe, 1), points: -15, max: 15,
        reason: "Doanh nghiệp đang lỗ (P/E âm)" });
    } else {
      const med = median(b.peHistory.map((x) => x.value).filter((x) => x > 0 && x < 200));
      if (Number.isFinite(med)) {
        const ratio = pe / med;
        c.push({ group: "Định giá", name: "P/E so với lịch sử 5 năm", value: `${fmt(pe, 1)} (TV ${fmt(med, 1)})`,
          points: valuationPoints(ratio, 15), max: 15,
          reason: ratio < 0.95 ? "P/E thấp hơn trung vị 5 năm: định giá hấp dẫn" : ratio > 1.1 ? "P/E cao hơn trung vị 5 năm: định giá đắt" : "P/E quanh mức trung bình lịch sử" });
      }
    }
  }

  // 2. P/B vs own 5-year median (10)
  const pb = R("PRICE_TO_BOOK");
  if (pb !== undefined && pb > 0) {
    const med = median(b.pbHistory.map((x) => x.value).filter((x) => x > 0 && x < 50));
    if (Number.isFinite(med)) {
      const ratio = pb / med;
      c.push({ group: "Định giá", name: "P/B so với lịch sử 5 năm", value: `${fmt(pb, 2)} (TV ${fmt(med, 2)})`,
        points: valuationPoints(ratio, 10), max: 10,
        reason: ratio < 0.95 ? "P/B thấp hơn trung vị lịch sử" : ratio > 1.1 ? "P/B cao hơn trung vị lịch sử" : "P/B quanh mức trung bình" });
    }
  }

  // 3. P/E vs industry median (10)
  const indPe = b.industryMedian?.pe;
  if (pe !== undefined && pe > 0 && indPe && indPe > 0) {
    const ratio = pe / indPe;
    c.push({ group: "Định giá", name: `P/E so với ngành (${b.industryMedian?.name ?? ""})`, value: `${fmt(pe, 1)} / ${fmt(indPe, 1)}`,
      points: valuationPoints(ratio, 10), max: 10,
      reason: ratio < 0.95 ? "Rẻ hơn trung vị ngành" : ratio > 1.1 ? "Đắt hơn trung vị ngành" : "Ngang trung vị ngành" });
  }

  // 4. ROE (15)
  const roe = R("ROAE_TR_AVG5Q");
  if (roe !== undefined) {
    const pts = roe > 0.2 ? 15 : roe > 0.15 ? 10 : roe > 0.1 ? 3 : roe > 0.05 ? -5 : -15;
    c.push({ group: "Chất lượng", name: "ROE (TB 5 quý)", value: pct(roe), points: pts, max: 15,
      reason: roe > 0.15 ? "Hiệu quả sử dụng vốn tốt" : roe > 0.1 ? "ROE trung bình" : "ROE thấp" });
  }

  // 5. Trailing EPS growth y/y (15)
  const eps = b.epsHistory;
  if (eps.length >= 5) {
    const now = eps[eps.length - 1].value, yearAgo = eps[eps.length - 5].value;
    if (yearAgo > 0) {
      const g = now / yearAgo - 1;
      const pts = g > 0.2 ? 15 : g > 0.1 ? 8 : g > 0 ? 2 : g > -0.1 ? -8 : -15;
      c.push({ group: "Tăng trưởng", name: "EPS 4 quý so với cùng kỳ", value: pct(g), points: pts, max: 15,
        reason: g > 0.1 ? "Lợi nhuận/cp tăng trưởng tốt" : g > 0 ? "Tăng trưởng nhẹ" : "EPS suy giảm" });
    } else if (now > 0) {
      c.push({ group: "Tăng trưởng", name: "EPS 4 quý so với cùng kỳ", value: "Lỗ → lãi", points: 8, max: 15, reason: "Doanh nghiệp đã có lãi trở lại" });
    }
  }

  // 6. Net profit (parent) TTM growth (10)
  const fq = b.financials;
  const np = fq.map((q) => q.items["23000"]);
  const last = fq.length - 1;
  const npNow = ttm(np, last), npPrev = ttm(np, last - 4);
  if (npNow !== undefined && npPrev !== undefined && npPrev > 0) {
    const g = npNow / npPrev - 1;
    const pts = g > 0.2 ? 10 : g > 0.1 ? 5 : g > 0 ? 1 : g > -0.1 ? -5 : -10;
    c.push({ group: "Tăng trưởng", name: "LNST công ty mẹ 4 quý", value: `${fmt(npNow / 1e9, 0)} tỷ (${pct(g)})`, points: pts, max: 10,
      reason: g > 0 ? "Lợi nhuận tăng so với 4 quý trước" : "Lợi nhuận giảm so với 4 quý trước" });
  }

  // 7. Leverage, non-banks only (5)
  const lastQ = fq[last]?.items;
  if (lastQ && !isBank(b) && lastQ["13000"] !== undefined && lastQ["14000"] > 0) {
    const de = lastQ["13000"] / lastQ["14000"];
    const pts = de < 1 ? 5 : de < 2 ? 0 : -5;
    c.push({ group: "Chất lượng", name: "Nợ phải trả / Vốn chủ", value: fmt(de, 2), points: pts, max: 5,
      reason: de < 1 ? "Đòn bẩy thấp, an toàn" : de < 2 ? "Đòn bẩy vừa phải" : "Đòn bẩy cao" });
  }

  // 8. Long trend: MA200 (15)
  const close = b.bars.map((x) => x.close);
  const ma200 = sma(close, 200);
  const i = close.length - 1;
  if (i >= 220 && Number.isFinite(ma200[i])) {
    const above = close[i] > ma200[i];
    c.push({ group: "Xu hướng dài", name: "Giá so với MA200", value: `${fmt(close[i])} / ${fmt(ma200[i])}`, points: above ? 8 : -8, max: 8,
      reason: above ? "Giá trên MA200: xu hướng dài hạn tăng" : "Giá dưới MA200: xu hướng dài hạn giảm" });
    const slope = ma200[i] / ma200[i - 20] - 1;
    c.push({ group: "Xu hướng dài", name: "Độ dốc MA200 (20 phiên)", value: pct(slope, 2),
      points: Math.round(clamp(slope / 0.02, -1, 1) * 7), max: 7, reason: slope > 0 ? "MA200 đi lên" : "MA200 đi xuống" });
  }

  // 9. Dividend yield (5)
  const dy = R("DIVIDEND_YIELD");
  if (dy !== undefined) {
    const pts = dy > 0.05 ? 5 : dy > 0.02 ? 2 : 0;
    c.push({ group: "Cổ tức", name: "Tỷ suất cổ tức", value: pct(dy), points: pts, max: 5,
      reason: dy > 0.05 ? "Cổ tức tiền mặt hấp dẫn" : dy > 0.02 ? "Có trả cổ tức" : "Cổ tức thấp hoặc không có" });
  }

  return finalize(c);
}

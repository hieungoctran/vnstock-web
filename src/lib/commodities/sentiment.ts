// Asset classification and price-impact scoring of headlines (negative = pushes price down = favours SELL).
// Ported from market-news-sell/lib/sentiment.mjs.
export type Asset = "XAU" | "BTC" | "OIL";
type Rule = [RegExp, number];
export interface Driver { k: string; w: number }
export const ASSET_RX: Record<Asset | "MACRO", RegExp> = {
  XAU: /\bgold\b|xau|bullion|precious metal|giá vàng|\bvàng\b|spdr gold|\bgld\b/i,
  BTC: /bitcoin|\bbtc\b|crypto|tiền số|tiền mã hóa|tiền điện tử|ibit|microstrategy|strategy inc|saylor|spot etf/i,
  OIL: /\boil\b|crude|brent|\bwti\b|opec|petroleum|barrel|hormuz|refiner|gasoline|\bdầu\b|giá dầu|xăng dầu|eia inventor|rig count/i,
  MACRO: /\bfed\b|fomc|powell|waller|williams|federal reserve|rate hike|rate cut|treasury yield|10-year|dollar index|\bdxy\b|\bcpi\b|\bpce\b|payroll|\bnfp\b|jobs report|inflation|lãi suất|đồng usd|\bfed\b/i,
};

// [regex, trọng số]. Dương = đẩy giá lên, Âm = đẩy giá xuống
const L: Record<Asset | "MACRO", Rule[]> = {
  MACRO: [
    [/rate hike|hikes? rates|raise(s|d)? rates|tighten|hawkish|tăng lãi suất|diều hâu/i, -2],
    [/half-point|50 ?(basis|bp)/i, -1],
    [/strong(er)? dollar|dollar (rall|surge|gain|climb|jump|strength)|dollar.*(high|peak)|usd tăng/i, -1.5],
    [/yields? (rise|rising|climb|jump|surge|hit|top)|yields? .*(high|5%)|lợi suất tăng/i, -1.5],
    [/(hot|sticky|higher|accelerat).{0,20}(inflation|cpi|pce)|(inflation|cpi|pce).{0,20}(hot|rise|higher|accelerat|beat)/i, -1],
    [/strong (jobs|payroll|hiring)|payrolls? (beat|surge|jump)/i, -1],
    [/rate cut|cuts? rates|dovish|easing|pause|giảm lãi suất|bồ câu/i, 2],
    [/weak(er)? dollar|dollar (fall|drop|slip|slide|weak|retreat)|usd giảm/i, 1.5],
    [/yields? (fall|drop|slip|ease|retreat|decline)/i, 1.5],
    [/weak (jobs|hiring|payroll|labor)|(jobs|payroll|hiring).{0,15}(miss|weak|slow)|unemployment (rise|jump)|recession/i, 1],
    [/(cool|soft|lower|slow).{0,20}(inflation|cpi|pce)/i, 1],
  ],
  XAU: [
    [/safe[- ]haven|trú ẩn|risk[- ]off/i, 1.5],
    [/central bank.{0,20}(buy|purchas|demand)|ngân hàng trung ương mua/i, 1.5],
    [/(etf )?inflow|holdings (rise|increase)/i, 1],
    [/geopolitic|war|attack|missile|conflict|tension|địa chính trị|chiến sự|xung đột/i, 1],
    [/record high|all[- ]time high|\bath\b|đỉnh lịch sử|kỷ lục/i, 1],
    [/(gold|xau|vàng).{0,25}(rall|surge|jump|soar|climb|gain|rise|rebound|tăng)/i, 1.2],
    [/outflow|holdings (fall|drop|slip|decline)|bán ròng/i, -1],
    [/ceasefire|peace (deal|talk|prospect)|truce|de-escalat|hạ nhiệt|ngừng bắn/i, -1.5],
    [/(gold|xau|vàng).{0,25}(fall|drop|slip|slide|plunge|tumble|decline|lose|retreat|loss|giảm|lao dốc)/i, -1.2],
    [/(cut|lower)s? .{0,20}(gold|price) (forecast|target)/i, -1],
    [/profit[- ]taking|chốt lời/i, -0.8],
  ],
  BTC: [
    [/outflow|bán ròng|rút vốn/i, -1.5],
    [/liquidat|thanh lý/i, -1],
    [/hack|exploit|stolen|breach|bị tấn công/i, -1.5],
    [/quantum|encryption (risk|fear|threat)/i, -1.2],
    [/\bsec\b.{0,20}(sue|lawsuit|charge)|crackdown|\bban\b|cấm/i, -1.5],
    [/sell[- ]?off|crash|plunge|tumble|slump|bear market|capitulat|lao dốc|sụp đổ|bán tháo/i, -1.5],
    [/(bitcoin|btc|crypto).{0,25}(fall|drop|slip|slide|decline|lose|sink|giảm)/i, -1],
    [/miner.{0,15}(sell|capitulat)|whale.{0,15}(sell|dump)/i, -1],
    [/inflow|mua ròng/i, 1.5],
    [/approv|adoption|strategic reserve|dự trữ chiến lược/i, 1.2],
    [/rally|surge|soar|jump|rebound|recover|breakout|bull|tăng mạnh|bứt phá/i, 1.2],
    [/record high|all[- ]time high|\bath\b|đỉnh mới/i, 1],
    [/(buy|accumulat|purchase)s? .{0,15}(bitcoin|btc)/i, 1],
    [/short squeeze/i, 1],
  ],
  OIL: [
    [/inventor(y|ies) (build|rise|rose|increase|jump|swell)|stockpiles? (rise|rose|build|swell)|build in (crude|stocks)|tồn kho tăng/i, -1.5],
    [/record (output|production)|production (rise|increase|hike|boost)|output (rise|increase|hike|boost)|raise output|add barrels|sản lượng tăng/i, -1.5],
    [/surplus|glut|oversuppl|dư cung/i, -1.5],
    [/weak demand|demand (concern|worr|slow|weak|fall)|nhu cầu yếu/i, -1.2],
    [/ceasefire|peace (deal|talk|prospect)|truce|de-escalat|ngừng bắn|hạ nhiệt/i, -1.5],
    [/(oil|crude|brent|wti|dầu).{0,25}(fall|drop|slip|slide|plunge|tumble|decline|retreat|lose|sink|giảm)/i, -1.2],
    [/sanctions? (eas|lift|relief)/i, -1],
    [/inventor(y|ies) (draw|fall|fell|decline|drop)|stockpiles? (fall|fell|drop|draw)|draw in (crude|stocks)|tồn kho giảm/i, 1.5],
    [/(output|production|supply) cuts?|cut (output|production)|giảm sản lượng/i, 1.5],
    [/attack|drone|mine strike|missile|seiz|disrupt|outage|hormuz|red sea|houthi|tấn công|gián đoạn/i, 1.5],
    [/sanction|embargo|cấm vận/i, 1],
    [/(oil|crude|brent|wti|dầu).{0,25}(rall|surge|jump|soar|climb|gain|rise|rebound|tăng)/i, 1.2],
    [/deficit|tight (market|supply)|thiếu hụt/i, 1],
  ],
};

export function classify(text: string, feedAsset: string | null): { assets: Asset[]; macro: boolean } {
  const hits: Asset[] = [];
  for (const a of ["XAU", "BTC", "OIL"] as Asset[]) if (ASSET_RX[a].test(text)) hits.push(a);
  if (!hits.length && feedAsset && feedAsset !== 'MACRO' && feedAsset in ASSET_RX) {
    // feed chuyên ngành (CoinDesk, OilPrice...) nhưng tiêu đề không nhắc rõ → vẫn gán, trọng số thấp
    hits.push(feedAsset as Asset);
  }
  const macro = ASSET_RX.MACRO.test(text) || feedAsset === 'MACRO';
  return { assets: hits, macro };
}

export function scoreFor(asset: Asset | "MACRO", text: string): { s: number; drivers: Driver[] } {
  let s = 0;
  const drivers: Driver[] = [];
  for (const [rx, w] of L[asset]) {
    const m = text.match(rx);
    if (m) { s += w; drivers.push({ k: m[0].toLowerCase().slice(0, 40), w }); }
  }
  return { s: Math.max(-3, Math.min(3, s)), drivers };
}

export function macroScore(text: string) {
  return scoreFor('MACRO', text);
}

// Mức nhạy của từng tài sản với tin vĩ mô (Fed/USD/lợi suất)
export const MACRO_BETA: Record<Asset, number> = { XAU: 1.0, BTC: 0.8, OIL: 0.35 };

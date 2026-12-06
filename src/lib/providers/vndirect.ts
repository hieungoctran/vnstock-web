// VNDirect public endpoints (finfo + dchart). Unofficial: shapes verified 2026-12-03.
import { fetchJson } from "../http";
import type {
  Bar, EventItem, FinancialQuarter, FlowDay, NewsItem, RatioMap, StockInfo,
} from "../types";

const FINFO = "https://api-finfo.vndirect.com.vn/v4";
const DCHART = "https://dchart-api.vndirect.com.vn/dchart/history";

interface Page<T> { data: T[]; totalElements?: number; totalPages?: number }

export async function getAllStocks(): Promise<StockInfo[]> {
  type Raw = { code: string; floor: string; companyName: string; shortName: string; indexCode?: string; listedDate?: string };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/stocks?q=type:STOCK~status:LISTED&size=3000&fields=code,floor,companyName,shortName,indexCode,listedDate`,
  );
  return j.data
    .filter((s) => /^[A-Z0-9]{3}$/.test(s.code) && ["HOSE", "HNX", "UPCOM"].includes(s.floor))
    .map((s) => ({
      code: s.code, floor: s.floor, companyName: s.companyName, shortName: s.shortName,
      indexCode: s.indexCode, listedDate: s.listedDate,
    }));
}

/** Map stock code -> Vietnamese industry name (ICB level 2). */
export async function getIndustryMap(): Promise<Record<string, string>> {
  type Raw = { vietnameseName: string; codeList: string };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/industry_classification?q=industryLevel:2&size=100&fields=vietnameseName,codeList`,
  );
  const map: Record<string, string> = {};
  for (const ind of j.data) for (const c of (ind.codeList ?? "").split(",")) if (c) map[c.trim()] = ind.vietnameseName;
  return map;
}

/** Daily adjusted OHLCV. Prices in thousand VND (stocks) or points (indices). */
export async function getBars(symbol: string, years = 5, resolution = "D"): Promise<Bar[]> {
  const to = Math.floor(Date.now() / 1000) + 86400;
  const from = to - Math.round(years * 365.25 * 86400);
  const j = await fetchJson<{ s: string; t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] }>(
    `${DCHART}?symbol=${encodeURIComponent(symbol)}&resolution=${resolution}&from=${from}&to=${to}`,
  );
  if (j.s !== "ok" || !j.t) return [];
  return j.t.map((t, i) => ({
    time: t, open: j.o[i], high: j.h[i], low: j.l[i], close: j.c[i], volume: j.v[i],
  }));
}

export const RATIO_CODES = [
  "PRICE_TO_EARNINGS", "PRICE_TO_BOOK", "PRICE_TO_SALES", "ROAE_TR_AVG5Q", "ROAA_TR_AVG5Q",
  "MARKETCAP", "DIVIDEND_YIELD", "EPS_TR", "BVPS_CR", "BETA", "NMVOLUME_AVG_CR_10D",
  "PRICE_HIGHEST_CR_52W", "PRICE_LOWEST_CR_52W", "OUTSTANDING_SHARES", "FREEFLOAT", "FOREIGN_OWNERSHIP",
];

export async function getRatios(code: string): Promise<RatioMap> {
  type Raw = { ratioCode: string; value: number; reportDate: string };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/ratios/latest?filter=ratioCode:${RATIO_CODES.join(",")}&where=code:${code}&order=reportDate&fields=ratioCode,value,reportDate`,
  );
  const out: RatioMap = {};
  for (const r of j.data ?? []) out[r.ratioCode] = { value: r.value, date: r.reportDate };
  return out;
}

export async function getRatioHistory(code: string, ratioCode: string, size: number) {
  type Raw = { reportDate: string; value: number };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/ratios?q=code:${code}~ratioCode:${ratioCode}&sort=reportDate:desc&size=${size}&fields=reportDate,value`,
  );
  return (j.data ?? []).map((r) => ({ date: r.reportDate, value: r.value })).reverse();
}

export async function getForeignFlow(code: string, size = 120): Promise<FlowDay[]> {
  type Raw = { tradingDate: string; buyVal: number; sellVal: number; netVal: number; netVol: number; currentRoom?: number };
  const j = await fetchJson<Page<Raw>>(`${FINFO}/foreigns?q=code:${code}&sort=tradingDate:desc&size=${size}`);
  return (j.data ?? [])
    .map((r) => ({ date: r.tradingDate, buyVal: r.buyVal, sellVal: r.sellVal, netVal: r.netVal, netVol: r.netVol, currentRoom: r.currentRoom }))
    .reverse();
}

export async function getProprietaryFlow(code: string, size = 120): Promise<FlowDay[]> {
  type Raw = { date: string; buyingVal: number; sellingVal: number; netVal: number; netVol: number };
  const j = await fetchJson<Page<Raw>>(`${FINFO}/proprietary_trading?q=code:${code}&sort=date:desc&size=${size}`);
  return (j.data ?? [])
    .map((r) => ({ date: r.date, buyVal: r.buyingVal, sellVal: r.sellingVal, netVal: r.netVal, netVol: r.netVol }))
    .reverse();
}

/** Key items whose codes are shared by corporate, bank and securities statement models. */
export const FIN_ITEMS: Record<string, string> = {
  "21001": "Doanh thu thuần",
  "23100": "Lợi nhuận gộp",
  "23800": "Lợi nhuận trước thuế",
  "23000": "LNST công ty mẹ",
  "23001": "EPS cơ bản (đ)",
  "12700": "Tổng tài sản",
  "13000": "Nợ phải trả",
  "14000": "Vốn chủ sở hữu",
};

/** Parent net profit per fiscal year, oldest first (annual reports). */
export async function getAnnualProfit(code: string, years = 6): Promise<{ year: number; value: number }[]> {
  type Raw = { numericValue: number; fiscalDate: string };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/financial_statements?q=code:${code}~reportType:ANNUAL~itemCode:23000&sort=fiscalDate:desc&size=${years * 2}`,
  );
  const by = new Map<number, number>();
  for (const r of j.data ?? []) { const y = Number(r.fiscalDate.slice(0, 4)); if (!by.has(y)) by.set(y, r.numericValue); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).slice(-years).map(([year, value]) => ({ year, value }));
}

export async function getFinancials(code: string, quarters = 12): Promise<FinancialQuarter[]> {
  type Raw = { itemCode: number; numericValue: number; fiscalDate: string };
  const items = Object.keys(FIN_ITEMS).join(",");
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/financial_statements?q=code:${code}~reportType:QUARTER~itemCode:${items}&sort=fiscalDate:desc&size=${quarters * 10}`,
  );
  const byDate = new Map<string, Record<string, number>>();
  for (const r of j.data ?? []) {
    const m = byDate.get(r.fiscalDate) ?? {};
    const k = String(Math.round(r.itemCode));
    if (m[k] === undefined) m[k] = r.numericValue;
    byDate.set(r.fiscalDate, m);
  }
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-quarters)
    .map(([fiscalDate, items]) => ({ fiscalDate, items }));
}

export async function getNews(code: string, size = 20): Promise<NewsItem[]> {
  type Raw = { newsId: string; newsTitle: string; newsAbstract: string; newsDate: string; newsTime: string; newsType: string; newsSource: string; newsUrl?: string };
  const j = await fetchJson<Page<Raw>>(
    `${FINFO}/news?q=tagCodes:${code}~locale:VN&sort=newsDate:desc~newsTime:desc&size=${size}&fields=newsId,newsTitle,newsAbstract,newsDate,newsTime,newsType,newsSource,newsUrl`,
  );
  return (j.data ?? []).map((r) => ({
    id: String(r.newsId), title: r.newsTitle?.trim() ?? "", abstract: r.newsAbstract ?? "", date: r.newsDate,
    time: r.newsTime, type: r.newsType, source: r.newsSource,
    url: r.newsUrl || `https://dstock.vndirect.com.vn/tin-tuc/${code}/${r.newsId}`,
  }));
}

export async function getEvents(code: string, size = 30): Promise<EventItem[]> {
  type Raw = { id: string; type: string; typeDesc: string; note: string; disclosureDate?: string; effectiveDate?: string; actualDate?: string };
  const j = await fetchJson<Page<Raw>>(`${FINFO}/events?q=code:${code}~locale:VN&sort=disclosureDate:desc&size=${size}`);
  return (j.data ?? []).map((r) => ({
    id: r.id, type: r.type, typeDesc: r.typeDesc, note: r.note,
    disclosureDate: r.disclosureDate, effectiveDate: r.effectiveDate, actualDate: r.actualDate,
  }));
}

/** Raw row of /v4/derivatives: futures (derType FU) and covered warrants (derType CW). */
export interface DerivativeRaw {
  code: string; derType: "FU" | "CW"; name: string; floor: string; status: string;
  underlyingAsset: string; underlyingType: string; multiplier: number; openInterest: number;
  expiryDate?: string; lastTradingDate?: string; firstTradingDate?: string;
  issuer?: string; issuerName?: string; exercisePrice?: number; exerciseRatio?: string; cwType?: string; period?: number;
  listedQtty?: number;
}

export async function getDerivatives(derType: "FU" | "CW"): Promise<DerivativeRaw[]> {
  const j = await fetchJson<Page<DerivativeRaw>>(`${FINFO}/derivatives?q=derType:${derType}~status:LISTED&size=2000`);
  return j.data ?? [];
}

// Cached data access. All pages and the scanner go through here.
import { cached, listScores } from "../cache";
import { median } from "../indicators";
import { marketOpenNow, TIMEFRAMES, type Timeframe } from "../market";
import type { Bar, StockBundle, StockInfo } from "../types";
import * as vnd from "./vndirect";

const MIN = 60, HOUR = 3600, DAY = 86400;

/** Bars for the live chart: refreshed every 15 s during the session, so many viewers share one upstream call. */
export const getChartBars = (symbol: string, tf: Timeframe): Promise<Bar[]> => {
  const { res, days } = TIMEFRAMES[tf];
  return cached(`chart:${tf}:${symbol}`, marketOpenNow() ? 15 : 6 * HOUR, () => vnd.getBars(symbol, days / 365.25, res));
};
/** Prices: 15 min during the session, 6 h otherwise. */
const priceTtl = () => (marketOpenNow() ? 15 * MIN : 6 * HOUR);

export async function getStockList(): Promise<StockInfo[]> {
  return cached("stocks:v1", DAY, async () => {
    const [list, ind] = await Promise.all([vnd.getAllStocks(), vnd.getIndustryMap().catch(() => ({}) as Record<string, string>)]);
    return list.map((s) => ({ ...s, industry: ind[s.code] })).sort((a, b) => a.code.localeCompare(b.code));
  });
}

export async function getStockInfo(code: string): Promise<StockInfo | undefined> {
  return (await getStockList()).find((s) => s.code === code);
}

export const getBars = (symbol: string, years = 5): Promise<Bar[]> =>
  cached(`bars:${symbol}:${years}`, priceTtl(), () => vnd.getBars(symbol, years));

function industryMedian(industry?: string) {
  if (!industry) return undefined;
  const peers = listScores().filter((s) => s.industry === industry);
  if (peers.length < 5) return undefined;
  return {
    name: industry,
    pe: median(peers.map((p) => p.pe ?? NaN).filter((x) => x > 0 && x < 200)),
    pb: median(peers.map((p) => p.pb ?? NaN).filter((x) => x > 0 && x < 50)),
  };
}

/** Everything about one stock. `lite` skips news/events/proprietary (used by the scanner). */
export async function getStockBundle(code: string, opts: { lite?: boolean } = {}): Promise<StockBundle | null> {
  const info = await getStockInfo(code);
  if (!info) return null;
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch((e) => { console.warn(`[${code}]`, String(e)); return fallback; });

  const [bars, ratios, peHistory, pbHistory, epsHistory, foreign, financials, annualProfit] = await Promise.all([
    safe(getBars(code), []),
    safe(cached(`ratios:${code}`, priceTtl(), () => vnd.getRatios(code)), {}),
    safe(cached(`pehist:${code}`, DAY, () => vnd.getRatioHistory(code, "PRICE_TO_EARNINGS", 1300)), []),
    safe(cached(`pbhist:${code}`, DAY, () => vnd.getRatioHistory(code, "PRICE_TO_BOOK", 1300)), []),
    safe(cached(`epshist:${code}`, DAY, () => vnd.getRatioHistory(code, "EPS_TR", 12)), []),
    safe(cached(`foreign:${code}`, priceTtl(), () => vnd.getForeignFlow(code, 120)), []),
    safe(cached(`fin:${code}`, DAY, () => vnd.getFinancials(code, 12)), []),
    safe(cached(`finy:${code}`, DAY, () => vnd.getAnnualProfit(code, 6)), []),
  ]);

  const [proprietary, news, events] = opts.lite
    ? [[], [], []]
    : await Promise.all([
        safe(cached(`prop:${code}`, priceTtl(), () => vnd.getProprietaryFlow(code, 120)), []),
        safe(cached(`news:${code}`, HOUR, () => vnd.getNews(code, 20)), []),
        safe(cached(`events:${code}`, HOUR, () => vnd.getEvents(code, 30)), []),
      ]);

  return {
    info, bars, ratios, peHistory, pbHistory, epsHistory, foreign, proprietary, financials, annualProfit, news, events,
    industryMedian: industryMedian(info.industry),
  };
}

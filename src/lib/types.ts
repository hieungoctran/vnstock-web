export interface Bar {
  time: number; // unix seconds (UTC midnight of trading day)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockInfo {
  code: string;
  floor: string; // HOSE | HNX | UPCOM
  companyName: string;
  shortName: string;
  indexCode?: string; // e.g. VN30
  listedDate?: string;
  industry?: string;
}

export type RatioMap = Record<string, { value: number; date: string }>;

export interface FlowDay {
  date: string;
  buyVal: number;
  sellVal: number;
  netVal: number;
  netVol: number;
  currentRoom?: number;
}

export interface NewsItem {
  id: string;
  title: string;
  abstract: string;
  date: string;
  time?: string;
  type: string;
  source?: string;
  url?: string;
}

export interface EventItem {
  id: string;
  type: string;
  typeDesc: string;
  note: string;
  disclosureDate?: string;
  effectiveDate?: string;
  actualDate?: string;
}

export interface FinancialQuarter {
  fiscalDate: string;
  items: Record<string, number>;
}

export type Signal = "BUY" | "HOLD" | "SELL";

export interface Criterion {
  group: string;
  name: string;
  value: string;
  points: number; // contribution
  max: number; // absolute max contribution
  reason: string;
}

export interface ScoreResult {
  score: number; // -100..100
  signal: Signal;
  criteria: Criterion[];
  coverage: number; // 0..1 share of max weight that had data
}

export interface TradePlan {
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target: number;
  atr: number;
}

export interface BacktestStats {
  horizon: number;
  buy: { count: number; winRate: number; avgReturn: number };
  sell: { count: number; winRate: number; avgReturn: number };
  baseline: { avgReturn: number };
}

export interface StockBundle {
  info: StockInfo;
  bars: Bar[];
  ratios: RatioMap;
  peHistory: { date: string; value: number }[];
  pbHistory: { date: string; value: number }[];
  epsHistory: { date: string; value: number }[];
  foreign: FlowDay[];
  proprietary: FlowDay[];
  financials: FinancialQuarter[];
  /** parent net profit per fiscal year, oldest first (Vietnamese stocks) */
  annualProfit?: { year: number; value: number }[];
  news: NewsItem[];
  events: EventItem[];
  industryMedian?: { pe?: number; pb?: number; name?: string };
}

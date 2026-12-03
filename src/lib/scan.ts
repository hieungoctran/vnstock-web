// Market-wide scan: score every listed stock and store the result in SQLite.
import { analyze } from "./analyze";
import { saveScore } from "./cache";
import { getStockBundle, getStockList } from "./providers";
import type { StockBundle } from "./types";
import type { Analysis } from "./analyze";

export type ScanSet = "VN30" | "HOSE" | "ALL";

export interface ScanStatus {
  running: boolean;
  set?: ScanSet;
  total: number;
  done: number;
  failed: number;
  startedAt?: number;
  finishedAt?: number;
  current?: string;
}

const g = globalThis as unknown as { __scan?: ScanStatus };
export const scanStatus = (): ScanStatus => g.__scan ?? { running: false, total: 0, done: 0, failed: 0 };

export function persistScore(b: StockBundle, a: Analysis) {
  saveScore({
    code: b.info.code, floor: b.info.floor, name: b.info.shortName || b.info.companyName,
    industry: b.info.industry ?? null, close: a.close, change_pct: a.changePct, avg_value: a.avgValue20 || 0,
    short_score: a.short.score, short_signal: a.short.signal, long_score: a.long.score, long_signal: a.long.signal,
    pe: b.ratios.PRICE_TO_EARNINGS?.value ?? null, pb: b.ratios.PRICE_TO_BOOK?.value ?? null,
    roe: b.ratios.ROAE_TR_AVG5Q?.value ?? null, updated_at: Date.now(),
  });
}

export async function runScan(set: ScanSet, log: (s: string) => void = () => {}): Promise<ScanStatus> {
  if (g.__scan?.running) return g.__scan;
  const list = await getStockList();
  const codes = list
    .filter((s) => set === "ALL" || (set === "HOSE" ? s.floor === "HOSE" : s.indexCode === "VN30"))
    .map((s) => s.code);
  const st: ScanStatus = { running: true, set, total: codes.length, done: 0, failed: 0, startedAt: Date.now() };
  g.__scan = st;

  let next = 0;
  const worker = async () => {
    while (next < codes.length) {
      const code = codes[next++];
      st.current = code;
      try {
        const b = await getStockBundle(code, { lite: true });
        const a = b && analyze(b);
        if (b && a) persistScore(b, a);
      } catch (e) {
        st.failed++;
        log(`${code}: ${String(e)}`);
      }
      st.done++;
      if (st.done % 25 === 0) log(`${st.done}/${st.total}`);
    }
  };
  try {
    await Promise.all(Array.from({ length: 4 }, worker));
  } finally {
    st.running = false;
    st.finishedAt = Date.now();
    st.current = undefined;
  }
  return st;
}

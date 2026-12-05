import { describe, expect, it } from "vitest";
import { buildFundamentals, lastUsCloseCutoff, usMarketOpenNow } from "../src/lib/us";
import type { Bar } from "../src/lib/types";

const DAY = 86400;
// 400 daily bars ending 2026-12-04, price 100 → 140
const end = Date.parse("2026-12-04T00:00:00Z") / 1000;
const bars: Bar[] = Array.from({ length: 400 }, (_, i) => {
  const c = 100 + (40 * i) / 399;
  return { time: end - (399 - i) * DAY, open: c, high: c, low: c, close: c, volume: 1e6 };
});
const empty = { trailingDilutedEPS: [], quarterlyDilutedEPS: [], quarterlyNetIncome: [], quarterlyTotalRevenue: [], quarterlyStockholdersEquity: [],
  quarterlyTotalLiabilitiesNetMinorityInterest: [], quarterlyOrdinarySharesNumber: [], annualStockholdersEquity: [], annualOrdinarySharesNumber: [], annualDilutedEPS: [] };
const qd = ["2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];

describe("US fundamentals mapping", () => {
  const f = {
    ...empty,
    trailingDilutedEPS: [{ date: "2025-09-30", value: 5 }, { date: "2026-09-30", value: 7 }],
    quarterlyNetIncome: qd.map((date) => ({ date, value: 175 })),
    quarterlyTotalRevenue: qd.map((date) => ({ date, value: 1000 })),
    quarterlyStockholdersEquity: qd.map((date) => ({ date, value: 2000 })),
    quarterlyTotalLiabilitiesNetMinorityInterest: qd.map((date) => ({ date, value: 3000 })),
    quarterlyOrdinarySharesNumber: qd.map((date) => ({ date, value: 100 })),
  };
  const r = buildFundamentals(bars, f, [{ time: end - 100 * DAY, amount: 1.4 }, { time: end - 500 * DAY, amount: 9 }]);

  it("computes the ratios the long score reads", () => {
    expect(r.ratios.PRICE_TO_EARNINGS.value).toBeCloseTo(140 / 7);
    expect(r.ratios.PRICE_TO_BOOK.value).toBeCloseTo((140 * 100) / 2000);
    expect(r.ratios.ROAE_TR_AVG5Q.value).toBeCloseTo(700 / 2000);
    expect(r.ratios.DIVIDEND_YIELD.value).toBeCloseTo(1.4 / 140); // only the last 12 months
    expect(r.ratios.MARKETCAP.value).toBeCloseTo(14000);
  });
  it("builds P/E history from the price on each report date", () => {
    const p = r.peHistory.find((x) => x.date === "2026-09-30")!;
    expect(p.value).toBeGreaterThan(100 / 7);
    expect(p.value).toBeLessThan(140 / 7);
    expect(r.peHistory.some((x) => x.date === "2025-09-30")).toBe(false); // no price that day
  });
  it("maps statements to the VN item codes", () => {
    const last = r.financials.at(-1)!;
    expect(last.items["23000"]).toBe(175);
    expect(last.items["13000"]).toBe(3000);
    expect(last.items["14000"]).toBe(2000);
  });
  it("rescales a share count that belongs to another share class", () => {
    // net income 700 / EPS 7 = 100 shares, but Yahoo reports 1 (e.g. class A only)
    const g = buildFundamentals(bars, { ...f, quarterlyOrdinarySharesNumber: qd.map((date) => ({ date, value: 1 })) }, []);
    expect(g.ratios.MARKETCAP.value).toBeCloseTo(14000);
    expect(g.ratios.PRICE_TO_BOOK.value).toBeCloseTo(7);
  });
});

describe("US session clock", () => {
  it("cutoff is the latest weekday 16:15 New York time", () => {
    // Sat 2026-12-05 10:00 UTC → Fri 2026-12-04 16:15 EST = 21:15 UTC
    expect(new Date(lastUsCloseCutoff(Date.parse("2026-12-05T10:00:00Z"))).toISOString()).toBe("2026-12-04T21:15:00.000Z");
    // Mon 2026-12-07 15:00 UTC (10:00 NY) → previous Friday
    expect(new Date(lastUsCloseCutoff(Date.parse("2026-12-07T15:00:00Z"))).toISOString()).toBe("2026-12-04T21:15:00.000Z");
    // summer (EDT): Wed 2026-07-01 21:00 UTC = 17:00 NY → same day 20:15 UTC
    expect(new Date(lastUsCloseCutoff(Date.parse("2026-07-01T21:00:00Z"))).toISOString()).toBe("2026-07-01T20:15:00.000Z");
  });
  it("knows the regular session", () => {
    expect(usMarketOpenNow(Date.parse("2026-12-07T15:00:00Z"))).toBe(true);
    expect(usMarketOpenNow(Date.parse("2026-12-05T15:00:00Z"))).toBe(false);
  });
});

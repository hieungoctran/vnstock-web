import { describe, expect, it } from "vitest";
import { gradeReport, makeCall, reportTime } from "../src/lib/us/earnings";
import { keyCode, keyHref, keyPrice, usKey, validKey } from "../src/lib/watchKey";
import type { Bar } from "../src/lib/types";

const DAY = 86400;
const start = Date.parse("2026-06-01T00:00:00Z") / 1000;
/** consecutive daily bars from 2026-06-01 (weekends included: the grading only cares about bar order) */
const mk = (closes: number[]): Bar[] => closes.map((c, i) => ({ time: start + i * DAY, open: c, high: c * 1.005, low: c * 0.995, close: c, volume: 1e6 }));
const wig = (i: number) => 1 + Math.sin(i * 1.3) * 0.004;
const dateOf = (i: number) => new Date((start + i * DAY) * 1000).toISOString().slice(0, 10);

describe("earnings grading", () => {
  // 100 calm bars, report on bar 100: stock +8% that day, index +1%
  const closes = Array.from({ length: 106 }, (_, i) => 100 * wig(i));
  for (let i = 100; i < closes.length; i++) closes[i] *= 1.08;
  const idx = mk(Array.from({ length: 106 }, (_, i) => 5000 * wig(i + 7) * (i >= 100 ? 1.01 : 1)));
  const bars = mk(closes);

  it("before-open report: previous close → report-day close, minus the index", () => {
    const g = gradeReport(bars, idx, dateOf(100), "bmo", "up")!;
    expect(g.r1).toBeCloseTo(closes[100] / closes[99] - 1, 6);
    expect(g.x1!).toBeGreaterThan(0.05);
    expect(g.verdict).toBe("hit");
    expect(g.final).toBe(true);
    expect(gradeReport(bars, idx, dateOf(100), "bmo", "down")!.verdict).toBe("miss");
    expect(gradeReport(bars, idx, dateOf(100), "bmo", "none")!.verdict).toBeNull();
  });
  it("after-close report: the reaction is the next session", () => {
    const g = gradeReport(bars, idx, dateOf(99), "amc", "up")!;
    expect(g.p0).toBeCloseTo(closes[99], 6);
    expect(g.r1).toBeCloseTo(closes[100] / closes[99] - 1, 6);
  });
  it("small moves are flat, not right or wrong", () => {
    // stock = index × (1, 1.01, 1, 1.01…): ±1% excess every day, then no excess move on the report day
    const ix = Array.from({ length: 106 }, (_, i) => 5000 * wig(i));
    const k = (i: number) => (i >= 100 ? 1.01 : i % 2 ? 1.01 : 1);
    const g = gradeReport(mk(ix.map((x, i) => (x / 50) * k(i))), mk(ix), dateOf(100), "bmo", "up")!;
    expect(g.thr!).toBeGreaterThan(0.009);
    expect(Math.abs(g.x1!)).toBeLessThan(0.001);
    expect(g.verdict).toBe("flat");
  });
  it("is pending until the reaction session exists", () => {
    const g = gradeReport(bars.slice(0, 100), idx, dateOf(100), "bmo", "up");
    expect(g?.r1 ?? null).toBeNull();
  });
});

describe("earnings call and timing", () => {
  it("calls the direction of the short-term score (±30), and nothing without history", () => {
    const down = mk(Array.from({ length: 150 }, (_, i) => 100 * (1 - 0.004 * i) * wig(i)));
    const c = makeCall(down, 149);
    expect(c.score).toBeLessThanOrEqual(-30);
    expect(c.dir).toBe("down");
    for (let n = 70; n < 150; n += 7) {
      const x = makeCall(mk(Array.from({ length: 150 }, (_, i) => 50 * (1 + 0.003 * Math.sin(i / 9) * i / 10) * wig(i))), n);
      expect(x.dir).toBe(x.score >= 30 ? "up" : x.score <= -30 ? "down" : "none");
    }
    expect(makeCall(down, 30).dir).toBe("none");
  });
  it("report time: 9:30 / 16:00 New York, winter and summer", () => {
    expect(new Date(reportTime("2026-12-08", "bmo")).toISOString()).toBe("2026-12-08T14:30:00.000Z");
    expect(new Date(reportTime("2026-12-08", "amc")).toISOString()).toBe("2026-12-08T21:00:00.000Z");
    expect(new Date(reportTime("2026-07-15", "amc")).toISOString()).toBe("2026-07-15T20:00:00.000Z");
  });
});

describe("watchlist keys", () => {
  it("keeps US tickers apart from Vietnamese codes", () => {
    expect(usKey("brk.b")).toBe("US:BRK.B");
    expect(keyCode("US:BRK.B")).toBe("BRK.B");
    expect(keyHref("US:AAPL")).toBe("/us/AAPL");
    expect(keyHref("FPT")).toBe("/co-phieu/FPT");
    expect(keyPrice("US:AAPL", 345.8)).toBe("$345.80");
    expect(validKey("US:BRK.B") && validKey("FPT") && validKey("US:GOOGL")).toBe(true);
    expect(validKey("US:../x") || validKey("US:")).toBe(false);
  });
});

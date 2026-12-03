import { describe, expect, it } from "vitest";
import { atr, bollinger, ema, macd, median, rsi, sma } from "@/lib/indicators";
import { finalize, toSignal } from "@/lib/scoring/common";
import { prepareShort, scoreShortAt } from "@/lib/scoring/short";
import type { Bar } from "@/lib/types";

// Wilder RSI sample series (StockCharts example; prices rounded to 2 dp, so match within 0.5)
const closes = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41, 46.22, 45.64, 46.21];

describe("indicators", () => {
  it("sma", () => {
    expect(sma([1, 2, 3, 4, 5], 3).slice(2)).toEqual([2, 3, 4]);
    expect(Number.isNaN(sma([1, 2, 3], 3)[1])).toBe(true);
  });

  it("ema seeds with sma then smooths", () => {
    const e = ema([1, 2, 3, 4, 5], 3);
    expect(e[2]).toBeCloseTo(2);
    expect(e[3]).toBeCloseTo(3);
    expect(e[4]).toBeCloseTo(4);
  });

  it("rsi matches the StockCharts worked example", () => {
    const r = rsi(closes, 14);
    expect(r[14]).toBeCloseTo(70.53, 0);
    expect(r[15]).toBeCloseTo(66.32, 0);
    expect(r[16]).toBeCloseTo(66.55, 0);
  });

  it("rsi is 100 for a series that only rises", () => {
    expect(rsi([1, 2, 3, 4, 5, 6], 3)[5]).toBe(100);
  });

  it("macd of a constant series is zero", () => {
    const m = macd(new Array(60).fill(10));
    expect(m.line[59]).toBeCloseTo(0);
    expect(m.hist[59]).toBeCloseTo(0);
  });

  it("bollinger of a constant series collapses to the price", () => {
    const b = bollinger(new Array(25).fill(5), 20, 2);
    expect(b.upper[24]).toBe(5);
    expect(b.lower[24]).toBe(5);
  });

  it("bollinger uses population standard deviation", () => {
    const v = [2, 4, 4, 4, 5, 5, 7, 9]; // mean 5, sd 2
    const b = bollinger(v, 8, 2);
    expect(b.mid[7]).toBe(5);
    expect(b.upper[7]).toBeCloseTo(9);
    expect(b.lower[7]).toBeCloseTo(1);
  });

  it("atr of constant-range bars equals the range", () => {
    const n = 30;
    const a = atr(new Array(n).fill(11), new Array(n).fill(9), new Array(n).fill(10), 14);
    expect(a[29]).toBeCloseTo(2);
  });

  it("median ignores NaN", () => {
    expect(median([3, NaN, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("scoring", () => {
  it("thresholds", () => {
    expect(toSignal(40)).toBe("BUY");
    expect(toSignal(39)).toBe("HOLD");
    expect(toSignal(-40)).toBe("SELL");
  });

  it("finalize rescales by available weight", () => {
    const r = finalize([{ group: "", name: "", value: "", points: 10, max: 20, reason: "" }]);
    expect(r.score).toBe(50);
    expect(r.coverage).toBeCloseTo(0.2);
  });

  function series(fn: (i: number) => number, n = 120): Bar[] {
    return Array.from({ length: n }, (_, i) => {
      const c = fn(i);
      return { time: 1_700_000_000 + i * 86400, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1e6 };
    });
  }

  it("steady uptrend scores positive, downtrend negative", () => {
    const up = series((i) => 10 + i * 0.1 + Math.sin(i) * 0.05);
    const down = series((i) => 30 - i * 0.1 + Math.sin(i) * 0.05);
    const su = scoreShortAt(prepareShort(up), up.length - 1);
    const sd = scoreShortAt(prepareShort(down), down.length - 1);
    expect(su.score).toBeGreaterThan(0);
    expect(sd.score).toBeLessThan(0);
    expect(su.score).toBeGreaterThan(sd.score);
  });
});

import { buildIndex, fold, search, shortCompany, type SearchItem } from "@/lib/search";

describe("search", () => {
  const mk = (c: string, n: string, liq = 1e9, v30: 0 | 1 = 0): SearchItem =>
    ({ c, n, sn: n, f: "HOSE", i: null, v30, p: null, ch: null, ss: null, ls: null, liq });
  const idx = buildIndex([
    mk("VNM", "Công ty Cổ phần Sữa Việt Nam", 1e11, 1),
    mk("VCB", "Ngân hàng TMCP Ngoại thương Việt Nam", 3e11, 1),
    mk("VND", "Công ty Cổ phần Chứng khoán VNDirect", 2e11),
    mk("FPT", "Công ty Cổ phần FPT", 5e11, 1),
    mk("FRT", "Công ty Cổ phần Bán lẻ Kỹ thuật số FPT", 1e11),
    mk("HPG", "Công ty Cổ phần Tập đoàn Hòa Phát", 6e11, 1),
  ]);

  it("folds Vietnamese accents one char per char", () => {
    expect(fold("Đường Hòa Phát")).toBe("duong hoa phat");
    expect(fold("Sữa").length).toBe(3);
  });

  it("shortens company names", () => {
    expect(shortCompany("Công ty Cổ phần Sữa Việt Nam")).toBe("Sữa Việt Nam");
    expect(shortCompany("Ngân hàng TMCP Ngoại thương Việt Nam")).toBe("Ngân hàng Ngoại thương Việt Nam");
  });

  it("ranks exact and prefix code matches first", () => {
    expect(search(idx, "fpt")[0].item.c).toBe("FPT");
    expect(search(idx, "fpt").map((h) => h.item.c)).toContain("FRT");
    expect(search(idx, "vn").slice(0, 2).map((h) => h.item.c).sort()).toEqual(["VND", "VNM"]);
  });

  it("matches names without accents and highlights them", () => {
    const h = search(idx, "sua")[0];
    expect(h.item.c).toBe("VNM");
    expect(h.display.slice(...h.nameMatches[0])).toBe("Sữa");
    expect(search(idx, "hoa phat")[0].item.c).toBe("HPG");
    expect(search(idx, "ngân hàng")[0].item.c).toBe("VCB");
  });

  it("returns nothing for no match", () => {
    expect(search(idx, "zzz")).toEqual([]);
  });
});

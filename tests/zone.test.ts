import { describe, expect, it } from "vitest";
import { prepareZone, zoneAt } from "../src/lib/scoring/zone";
import type { Bar } from "../src/lib/types";

const DAY = 86400;
const mk = (closes: number[], vol = (i: number) => 1e6 + (i % 7) * 1e4): Bar[] =>
  closes.map((c, i) => ({ time: 1_600_000_000 + i * DAY, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: vol(i) }));
/** small deterministic wiggle so indicators are not degenerate */
const wig = (i: number) => Math.sin(i * 1.7) * 0.004;

describe("price zone", () => {
  it("flags a long slide that has just bounced as a confirmed buy zone", () => {
    const closes = Array.from({ length: 300 }, (_, i) => 100 * (1 - 0.0025 * i) * (1 + wig(i))); // ~ -55% over the period
    closes.push(closes.at(-1)! * 1.01, closes.at(-1)! * 1.025); // two up days
    const p = prepareZone(mk(closes));
    const z = zoneAt(p, closes.length - 1, 10);
    expect(z.extremity).toBeLessThanOrEqual(-50);
    expect(z.zone).toBe("BUY_ZONE");
    expect(z.trend).toBe("DOWN");
    expect(z.confirmations.length).toBeGreaterThan(0);
  });

  it("does not call a falling stock a buy zone before it turns", () => {
    const closes = Array.from({ length: 300 }, (_, i) => 100 * (1 - 0.0025 * i) * (1 + wig(i)));
    const p = prepareZone(mk(closes));
    const z = zoneAt(p, closes.length - 1, 10);
    expect(z.zone).toBe("NEAR_BOTTOM");
  });

  it("marks a deep drop in a weak business as risky instead of a buy zone", () => {
    const closes = Array.from({ length: 300 }, (_, i) => 100 * (1 - 0.0025 * i) * (1 + wig(i)));
    closes.push(closes.at(-1)! * 1.01, closes.at(-1)! * 1.025);
    const z = zoneAt(prepareZone(mk(closes)), closes.length - 1, -30);
    expect(z.zone).toBe("RISKY_BOTTOM");
  });

  it("flags a strong rally as near the top", () => {
    const closes = Array.from({ length: 300 }, (_, i) => 50 * (1 + 0.004 * i) * (1 + wig(i)));
    const z = zoneAt(prepareZone(mk(closes)), closes.length - 1, 20);
    expect(z.extremity).toBeGreaterThanOrEqual(50);
    expect(["NEAR_TOP", "SELL_ZONE"]).toContain(z.zone);
    expect(z.trend).toBe("UP");
  });

  it("stays neutral in the middle of a range", () => {
    // flat price with small noise: no stretch in either direction
    const closes = Array.from({ length: 300 }, (_, i) => 100 * (1 + wig(i) + Math.sin(i * 0.37) * 0.003));
    const i = closes.length - 1;
    const z = zoneAt(prepareZone(mk(closes)), i, 20);
    expect(z.zone).toBe("NEUTRAL");
    expect(Math.abs(z.extremity)).toBeLessThan(50);
  });
});

describe("days in zone and table order", () => {
  it("counts sessions on the same side: long slide = many, flat then sudden drop = few", async () => {
    const { zoneStreak, extremityAt } = await import("../src/lib/scoring/zone");
    const slide = Array.from({ length: 300 }, (_, i) => 100 * (1 - 0.0025 * i) * (1 + wig(i)));
    const p1 = prepareZone(mk(slide));
    expect(zoneStreak(p1, slide.length - 1)).toBeGreaterThan(20);

    const flat = Array.from({ length: 280 }, (_, i) => 100 * (1 + wig(i)));
    let c = flat.at(-1)!;
    for (let k = 0; k < 6; k++) flat.push((c *= 0.95));
    const p2 = prepareZone(mk(flat));
    const i = flat.length - 1;
    expect(extremityAt(p2, i).score).toBeLessThanOrEqual(-50);
    const n = zoneStreak(p2, i);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(6);
    expect(zoneStreak(p2, 200)).toBe(0); // flat: not in a zone
  });

  it("buy candidates only: new entries before long-running ones, priority stocks first", async () => {
    const { rankZoneRows } = await import("../src/lib/zoneRank");
    const row = (code: string, zone: string, zone_score: number, zone_days: number | null, long_score = 0, reputable = 0) =>
      ({ code, zone, zone_score, zone_days, long_score, reputable }) as unknown as import("../src/lib/cache").ScoreRow;
    const out = rankZoneRows([
      row("OLD", "NEAR_BOTTOM", -95, 40), row("NEW", "NEAR_BOTTOM", -55, 1), row("MID", "NEAR_BOTTOM", -80, 6),
      row("NEW2", "NEAR_BOTTOM", -70, 3), row("BUY", "BUY_ZONE", -60, 30), row("TOP", "NEAR_TOP", 70, 2), row("SELL", "SELL_ZONE", 55, 50),
    ]).map((r) => r.code);
    expect(out).toEqual(["BUY", "NEW2", "NEW", "MID", "OLD"]); // stocks near a top are left out
    const vn30 = rankZoneRows([row("A", "NEAR_BOTTOM", -90, 1), row("V", "NEAR_BOTTOM", -55, 40), row("B", "BUY_ZONE", -60, 2)], (r) => r.code === "V").map((r) => r.code);
    expect(vn30).toEqual(["B", "V", "A"]); // buy zone first, then VN30 before the rest
    const solid = rankZoneRows([row("W", "NEAR_BOTTOM", -90, 1), row("S", "NEAR_BOTTOM", -55, 40, 45), row("B", "BUY_ZONE", -60, 2)]).map((r) => r.code);
    expect(solid).toEqual(["B", "S", "W"]); // near bottom with solid fundamentals before the other near-bottom stocks
    const deep = rankZoneRows([row("W", "NEAR_BOTTOM", -60, 1), row("R", "RISKY_BOTTOM", -80, 5, -45, 1), row("J", "RISKY_BOTTOM", -90, 1, -45, 0)]).map((r) => r.code);
    expect(deep).toEqual(["R", "W"]); // deep drop: kept for a reputable company, left out otherwise
  });
});

describe("reputation", () => {
  it("large, profitable 8 quarters, listed 3+ years", async () => {
    const { reputation } = await import("../src/lib/scoring/reputation");
    const q = (np: number[]) => np.map((v, i) => ({ fiscalDate: `2025-${i}`, items: { "23000": v } }));
    const now = Date.parse("2026-12-01");
    const base = { info: { code: "X", floor: "HOSE", companyName: "", shortName: "", listedDate: "2015-01-01" }, ratios: { MARKETCAP: { value: 20_000e9, date: "" } }, financials: q([1, 2, 3, 4, 5, 6, 7, 8]) };
    expect(reputation(base, now).ok).toBe(true);
    expect(reputation({ ...base, ratios: { MARKETCAP: { value: 2_000e9, date: "" } } }, now).ok).toBe(false);
    expect(reputation({ ...base, ratios: {}, info: { ...base.info, indexCode: "VN30" } }, now).ok).toBe(true);
    expect(reputation({ ...base, financials: q([1, 2, -3, 4, 5, 6, 7, 8]) }, now).ok).toBe(false);
    expect(reputation({ ...base, info: { ...base.info, listedDate: "2025-06-01" } }, now).ok).toBe(false);
  });
});

describe("reputable bottom threshold", () => {
  it("a −40..−50 drop is a bottom only with the reputable threshold", async () => {
    const { prepareZone, zoneAt, zoneStreak } = await import("../src/lib/scoring/zone");
    const t0 = Date.parse("2025-01-01") / 1000;
    const closes = Array.from({ length: 300 }, (_, i) => 100 + 10 * Math.sin(i / 15) - (i > 260 ? (i - 260) * 0.35 : 0));
    const bars = closes.map((c, i) => ({ time: t0 + i * 86400, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1e6 }));
    const p = prepareZone(bars);
    for (let i = 200; i < 300; i++) {
      const s = zoneAt(p, i).extremity;
      if (s <= -40 && s > -50) {
        expect(zoneAt(p, i).zone).toBe("NEUTRAL");
        expect(["NEAR_BOTTOM", "BUY_ZONE"]).toContain(zoneAt(p, i, 30, 0, 40).zone);
        expect(zoneStreak(p, i, 250, 40)).toBeGreaterThan(0);
        return;
      }
    }
    throw new Error("no bar in −40..−50");
  });
});

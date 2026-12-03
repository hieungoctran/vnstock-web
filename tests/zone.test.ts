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

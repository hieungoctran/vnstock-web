// Gold / bitcoin / oil desk: RSS parsing, headline scoring, sell plan, analysis validation and storage.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import seed from "@/data/commodity-analysis.json";

const DB = path.join(__dirname, "..", "data", `test-commodities-${process.pid}.db`);
process.env.VNSTOCK_DB = DB;

let c: typeof import("@/lib/commodities");
let sent: typeof import("@/lib/commodities/sentiment");
beforeAll(async () => {
  c = await import("@/lib/commodities");
  sent = await import("@/lib/commodities/sentiment");
});
afterAll(async () => {
  (await import("@/lib/cache")).closeDb();
  for (const f of [DB, DB + "-wal", DB + "-shm"]) fs.rmSync(f, { force: true });
});

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe("RSS and scoring", () => {
  it("parses items, splits the source off aggregator titles, drops non-http links", () => {
    const xml = `<rss><channel>
      <item><title><![CDATA[Gold slips as dollar firms - Reuters]]></title><link>https://x.test/a</link><pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>`;
    const items = c.parseFeed(xml, { name: "GN", url: "", asset: "XAU", aggregator: true });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Gold slips as dollar firms", source: "Reuters", link: "https://x.test/a" });
  });

  it("classifies and scores headlines", () => {
    expect(sent.classify("Bitcoin ETF outflows deepen", null).assets).toEqual(["BTC"]);
    expect(sent.scoreFor("BTC", "Bitcoin ETF outflows deepen").s).toBeLessThan(0);
    expect(sent.scoreFor("OIL", "Crude inventories draw sharply, oil rallies").s).toBeGreaterThan(0);
    expect(sent.classify("Fed signals rate hike", null)).toEqual({ assets: [], macro: true });
  });
});

describe("sell plan", () => {
  const px = { sym: "T", last: 100, prev: 101, chgPct: -1, sma20: 100, sma50: 105, rsi: 45, atr: 2, high20: 110, low20: 95, fromHigh20Pct: -9, trend: "down" as const, candles: {} };
  it("waits for a rally when news is bearish but price is low", () => {
    const p = c.sellPlan(-0.2, px);
    expect(p.state).toBe("WAIT_RALLY");
    expect(p.zone).toEqual([101, 103]);
    expect(p.invalidation).toBe(105);
    expect(p.target).toBe(98);
  });
  it("sell zone once price has rallied; avoid when news is bullish; no price", () => {
    expect(c.sellPlan(-0.2, { ...px, last: 102 }).state).toBe("SELL_ZONE");
    expect(c.sellPlan(0.3, { ...px, last: 102 }).state).toBe("AVOID");
    expect(c.sellPlan(0, { error: "x" }).state).toBe("NO_PRICE");
  });
});

describe("daily analysis", () => {
  it("accepts the bundled analysis and rejects broken ones", () => {
    expect(c.checkAnalysis(seed)).toEqual([]);
    const bad = clone(seed) as Record<string, unknown> & { assets: { BTC: { conviction: number } } };
    bad.asOf = "4/12";
    bad.assets.BTC.conviction = 9;
    bad.sources = [];
    const errs = c.checkAnalysis(bad);
    expect(errs).toEqual(expect.arrayContaining([expect.stringContaining("asOf"), expect.stringContaining("BTC.conviction"), expect.stringContaining("sources")]));
    expect(c.checkAnalysis(null)).not.toEqual([]);
    const badBias = clone(seed) as { calendar: { bias?: unknown }[] };
    badBias.calendar[0].bias = { XAU: { dir: "sideways", note: "x" } };
    expect(c.checkAnalysis(badBias).join()).toContain("bias");
    delete badBias.calendar[0].bias; // bias is optional (older analyses have none)
    expect(c.checkAnalysis(badBias)).toEqual([]);
  });

  it("serves the bundled copy until a newer one is saved, never an older one", () => {
    expect(c.getAnalysis().asOf).toBe(seed.asOf);
    const newer = { ...clone(seed), asOf: "2099-01-01" } as unknown as import("@/lib/commodities").Analysis;
    c.saveAnalysis(newer);
    expect(c.getAnalysis().asOf).toBe("2099-01-01");
    expect(c.getAnalysis().generatedAt).toBeTruthy();
    c.saveAnalysis({ ...newer, asOf: "2000-01-01" });
    expect(c.getAnalysis().asOf).toBe(seed.asOf);
  });
});

describe("event track record", () => {
  const H = 3600e3;
  const at = Date.parse("2026-12-04T13:30:00Z");
  // hourly bars with ±0.1% wiggle before the release, then a 1% drop
  const bars = (drop: number) => {
    const out: { t: number; c: number }[] = [];
    let c = 100;
    for (let t = at - 60 * H - 30 * 60e3; t < at + 30 * H; t += H) {
      c = t + H <= at ? 100 * (1 + (out.length % 2 ? 0.001 : -0.001)) : 100 * (1 + drop);
      out.push({ t, c });
    }
    return out;
  };

  it("grades by the 4h move from the last close before the release", () => {
    const g = c.gradeAsset({ dir: "down", note: "" }, at, bars(-0.01), at + 30 * H);
    expect(g.p0At).toBeLessThanOrEqual(at);
    expect(g.moves[4]).toBeLessThan(-0.8);
    expect(g.moves[24]).toBeDefined();
    expect(g.verdict).toBe("hit");
    expect(c.gradeAsset({ dir: "up", note: "" }, at, bars(-0.01), at + 30 * H).verdict).toBe("miss");
    expect(c.gradeAsset({ dir: "mixed", note: "" }, at, bars(-0.01), at + 30 * H).verdict).toBe("ungraded");
  });

  it("calls a move inside ordinary noise flat, and waits for the 4h bar", () => {
    expect(c.gradeAsset({ dir: "down", note: "" }, at, bars(-0.0005), at + 30 * H).verdict).toBe("flat");
    expect(c.gradeAsset({ dir: "down", note: "" }, at, bars(-0.01), at + 2 * H).verdict).toBe("pending");
  });

  it("takes the call only from analyses received before the event", async () => {
    const ev = (dir: "up" | "down") => ({
      ...clone(seed),
      calendar: [{ id: "t-event", at: new Date(at).toISOString(), date: "x", event: "Test", impact: "XAU", bias: { XAU: { dir, note: dir } } },
        ...clone(seed).calendar.slice(1)],
    }) as unknown as import("@/lib/commodities").Analysis;
    c.saveAnalysis(ev("down"), at - 5 * H);
    c.saveAnalysis({ ...ev("up"), results: [{ id: "t-event", actual: "NFP +200K" }] }, at + 2 * H); // after: must not change the call
    const row = c.listEvents().find((e) => e.id === "t-event")!;
    expect(row.bias.XAU?.dir).toBe("down");
    expect(row.callAt).toBe(at - 5 * H);
    expect(row.result?.actual).toBe("NFP +200K");

    const n = await c.gradeEvents(at + 30 * H, async () => bars(-0.01));
    expect(n).toBeGreaterThan(0);
    const graded = c.listEvents().find((e) => e.id === "t-event")!;
    expect(graded.grades.XAU?.verdict).toBe("hit");
    expect(graded.final).toBe(true);
    expect(c.trackRecord([graded]).XAU).toMatchObject({ hit: 1, miss: 0 });
  });
});

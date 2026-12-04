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

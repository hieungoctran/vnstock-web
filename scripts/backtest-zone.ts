// Market-wide backtest of the price zones, using daily bars already in the local cache.
// Usage: npx tsx scripts/backtest-zone.ts [minAvgValueVND=5e9] [threshold=50]
// For each zone, a new event is counted when a stock enters the zone (not again until it has left it
// for 5 sessions), then forward returns are measured. Baseline = every stock-day.
import zlib from "node:zlib";
import { getDb } from "../src/lib/cache";
import { sma } from "../src/lib/indicators";
import { confirmationsAt, extremityAt, prepareZone, trendAt, type Zone } from "../src/lib/scoring/zone";
import type { Bar } from "../src/lib/types";

const MIN_VALUE = Number(process.argv[2] ?? 5e9);
const TH = Number(process.argv[3] ?? 50);
const HORIZONS = [10, 20, 60];

type Bucket = { n: number; rets: number[][] };
const mk = (): Bucket => ({ n: 0, rets: HORIZONS.map(() => []) });
const buckets = new Map<string, Bucket>();
const get = (k: string) => buckets.get(k) ?? (buckets.set(k, mk()), buckets.get(k)!);

const rows = getDb().prepare("SELECT key, value FROM kv WHERE key LIKE 'bars:%:5'").all() as { key: string; value: Uint8Array | string }[];
const decode = (v: Uint8Array | string) => JSON.parse(typeof v === "string" ? v : zlib.gunzipSync(v).toString("utf8"));
let stocks = 0;

for (const r of rows) {
  const code = r.key.split(":")[1];
  if (!/^[A-Z0-9]{3}$/.test(code)) continue;
  const bars = decode(r.value) as Bar[];
  if (bars.length < 400) continue;
  const p = prepareZone(bars);
  const value = sma(bars.map((b) => b.close * 1000 * b.volume), 20);
  stocks++;
  let lastZone: string | null = null, lastZoneAt = -99;
  for (let i = 260; i < bars.length - 1; i++) {
    if (!(value[i] >= MIN_VALUE)) continue;
    const fwd = HORIZONS.map((h) => (i + h < bars.length ? p.close[i + h] / p.close[i] - 1 : NaN));
    const base = get("ALL (mọi ngày)");
    base.n++; fwd.forEach((x, k) => Number.isFinite(x) && base.rets[k].push(x));
    const yb = get(`ALL · ${new Date(bars[i].time * 1000).getUTCFullYear()}`);
    yb.n++; fwd.forEach((x, k) => Number.isFinite(x) && yb.rets[k].push(x));

    const { score } = extremityAt(p, i);
    let zone: Zone = "NEUTRAL";
    if (score <= -TH) zone = confirmationsAt(p, i, 1).length ? "BUY_ZONE" : "NEAR_BOTTOM";
    else if (score >= TH) zone = confirmationsAt(p, i, -1).length ? "SELL_ZONE" : "NEAR_TOP";
    if (zone === "NEUTRAL") continue;
    // one event per episode
    if (zone === lastZone && i - lastZoneAt < 5) { lastZoneAt = i; continue; }
    lastZone = zone; lastZoneAt = i;
    const trend = trendAt(p, i);
    const year = new Date(bars[i].time * 1000).getUTCFullYear();
    for (const k of [zone, `${zone} · ${trend}`, `${zone} · ${year}`]) {
      const b = get(k);
      b.n++; fwd.forEach((x, h) => Number.isFinite(x) && b.rets[h].push(x));
    }
  }
}

const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? NaN; };
const P = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(7);
console.log(`stocks=${stocks}  min avg value=${(MIN_VALUE / 1e9).toFixed(0)} tỷ  threshold=±${TH}`);
console.log("zone".padEnd(28), "events".padStart(7), ...HORIZONS.flatMap((h) => [`up${h}`.padStart(7), `avg${h}`.padStart(7), `med${h}`.padStart(7)]));
const order = ["ALL (mọi ngày)", "BUY_ZONE", "NEAR_BOTTOM", "SELL_ZONE", "NEAR_TOP"];
const keys = [...buckets.keys()].sort((a, b) => {
  const ia = order.findIndex((o) => a.startsWith(o)), ib = order.findIndex((o) => b.startsWith(o));
  return ia - ib || a.localeCompare(b);
});
for (const k of keys) {
  const b = buckets.get(k)!;
  console.log(k.padEnd(28), String(b.n).padStart(7), ...b.rets.flatMap((r) => [P(r.filter((x) => x > 0).length / (r.length || 1)), P(avg(r)), P(med(r))]));
}

// --write: save the summary shown on the site (src/data/zone-backtest.json)
if (process.argv.includes("--write")) {
  const fs = await import("node:fs");
  const sum = (k: string) => {
    const b = buckets.get(k);
    if (!b) return null;
    const [, r20, r60] = b.rets;
    return { events: b.n, up20: r20.filter((x) => x > 0).length / (r20.length || 1), avg20: avg(r20), up60: r60.filter((x) => x > 0).length / (r60.length || 1), avg60: avg(r60) };
  };
  const out = {
    generatedAt: new Date().toISOString().slice(0, 10), stocks, minAvgValue: MIN_VALUE, threshold: TH,
    baseline: sum("ALL (mọi ngày)"),
    zones: Object.fromEntries(["BUY_ZONE", "NEAR_BOTTOM", "SELL_ZONE", "NEAR_TOP"].map((z) => [z, sum(z)])),
  };
  fs.mkdirSync("src/data", { recursive: true });
  fs.writeFileSync("src/data/zone-backtest.json", JSON.stringify(out, null, 2) + "\n");
  console.log("wrote src/data/zone-backtest.json");
}

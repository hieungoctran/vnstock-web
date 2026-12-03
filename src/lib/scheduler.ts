// Background jobs for the hosted server (enabled with AUTO_SCAN=1):
// - full-market scan once per trading day after the close (16:00 Vietnam time),
//   and right away on a fresh deploy whose database has no scores yet;
// - daily cleanup of long-expired cache rows.
import { listScores, purgeExpired } from "./cache";
import { runScan, scanStatus } from "./scan";

const CHECK_EVERY_MS = 10 * 60_000;
const SCAN_AFTER_HOUR_VN = 16;

const vnNow = () => new Date(Date.now() + 7 * 3600e3); // read with getUTC* = Vietnam wall clock
const vnDay = (ms: number) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);

function scannedToday(): boolean {
  const rows = listScores();
  if (rows.length < 100) return false;
  const today = vnDay(Date.now());
  const fresh = rows.filter((r) => vnDay(r.updated_at) === today).length;
  return fresh / rows.length >= 0.9;
}

let lastPurgeDay = "";

async function tick() {
  try {
    const now = vnNow();
    const day = now.toISOString().slice(0, 10);
    if (day !== lastPurgeDay) {
      lastPurgeDay = day;
      console.log(`[scheduler] purged ${purgeExpired(7)} expired cache rows`);
    }
    if (scanStatus().running) return;
    const empty = listScores().length < 100;
    const weekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
    const afterClose = now.getUTCHours() >= SCAN_AFTER_HOUR_VN;
    if (empty || (weekday && afterClose && !scannedToday())) {
      console.log(`[scheduler] starting full-market scan (${empty ? "empty database" : "daily"})`);
      const t = Date.now();
      const st = await runScan("ALL", (s) => console.log("[scan]", s));
      console.log(`[scheduler] scan done: ${st.done - st.failed}/${st.total} ok, ${st.failed} failed, ${Math.round((Date.now() - t) / 60000)} min`);
    }
  } catch (e) {
    console.error("[scheduler]", e);
  }
}

export function startScheduler() {
  const g = globalThis as unknown as { __schedulerStarted?: boolean };
  if (g.__schedulerStarted) return;
  g.__schedulerStarted = true;
  console.log("[scheduler] started");
  setTimeout(tick, 30_000); // let the server finish booting first
  setInterval(tick, CHECK_EVERY_MS).unref();
}

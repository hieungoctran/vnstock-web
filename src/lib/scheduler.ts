// Background jobs for the hosted server (enabled with AUTO_SCAN=1):
// - keep every stock scored since the latest trading-day close (16:00 Vietnam time, Mon–Fri).
//   A fresh deploy scans the whole market; a scan cut short by a restart resumes where it stopped;
//   each weekday after 16:00 the market is rescanned;
// - daily cleanup of long-expired cache rows;
// - the gold / bitcoin / oil news desk refreshed every 10 minutes;
// - the S&P 500 scored after each US close (16:15 New York time), in parallel with the Vietnamese scan;
// - US earnings calendar: calls locked before each report, graded after (hourly);
// - email / Telegram alerts for watched stocks whose zone or signal changed at the close;
// - "Nhận định YouTuber": new videos of followed channels summarised (Gemini + Claude), old calls graded.
import { listScores, purgeExpired } from "./cache";
import { analyze } from "./analyze";
import { getStockBundle, getStockList } from "./providers";
import { persistScore, runScan, scanStatus } from "./scan";
import { dispatchAlerts } from "./alerts";
import { mailEnabled, sendMail } from "./mail";
import { botEnabled, telegramSender } from "./telegram";
import { getAnalysis, getDesk, gradeEvents } from "./commodities";
import { lastUsCloseCutoff, listUsScores, runUsScan, US_STOCKS, usScanStatus } from "./us";
import { earningsTick } from "./us/earnings";
import { ytTick } from "./youtube";

const CHECK_EVERY_MS = 10 * 60_000;
const CLOSE_HOUR_VN = 16;
const VN_OFFSET_MS = 7 * 3600e3;

/** Latest Mon–Fri 16:00 Vietnam time that is not in the future, as epoch ms. */
export function lastCloseCutoff(now = Date.now()): number {
  const vn = new Date(now + VN_OFFSET_MS);
  for (let back = 0; back < 8; back++) {
    const d = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() - back, CLOSE_HOUR_VN));
    const cutoff = d.getTime() - VN_OFFSET_MS;
    const dow = d.getUTCDay();
    if (dow >= 1 && dow <= 5 && cutoff <= now) return cutoff;
  }
  return now - 7 * 86400e3;
}

let lastPurgeDay = "";

async function tick() {
  try {
    const day = new Date(Date.now() + VN_OFFSET_MS).toISOString().slice(0, 10);
    if (day !== lastPurgeDay) {
      lastPurgeDay = day;
      console.log(`[scheduler] purged ${purgeExpired(7)} expired cache rows`);
    }
    // keep the gold / bitcoin / oil desk warm so visitors never wait for ~30 feeds
    getDesk().catch((e) => console.warn("[scheduler] hang-hoa:", e.message));
    getAnalysis(); // makes sure the bundled analysis is in the event history
    gradeEvents().then((n) => n && console.log(`[scheduler] graded ${n} commodity events`)).catch((e) => console.warn("[scheduler] grading:", e.message));
    earningsTick((m) => console.log("[earnings]", m)).catch((e) => console.warn("[scheduler] earnings:", e.message));
    ytTick((m) => console.log("[youtube]", m)).catch((e) => console.warn("[scheduler] youtube:", e.message));
    if (!usScanStatus().running) {
      const uc = lastUsCloseCutoff();
      const uf = listUsScores().filter((r) => r.updated_at >= uc && r.zone_days != null && r.reputable != null).length;
      if (uf < US_STOCKS.length * 0.9) {
        console.log(`[scheduler] US: ${uf}/${US_STOCKS.length} scored since ${new Date(uc).toISOString()}, scanning the rest`);
        runUsScan((m) => console.log("[us-scan]", m), { skipUpdatedSince: uc })
          .then((st) => console.log(`[scheduler] US scan done: ${st.done - st.failed}/${st.total} ok, ${st.failed} failed`))
          .catch((e) => console.warn("[scheduler] US scan:", e.message));
      }
    }
    if (scanStatus().running) return;

    const total = (await getStockList()).length;
    const cutoff = lastCloseCutoff();
    // rows without a zone / streak / reputation come from an older version: rescan them too
    const fresh = listScores().filter((r) => r.updated_at >= cutoff && r.zone != null && r.zone_days != null && r.reputable != null).length;
    if (total > 0 && fresh < total * 0.9) {
      console.log(`[scheduler] ${fresh}/${total} stocks scored since ${new Date(cutoff).toISOString()}, scanning the rest`);
      const t = Date.now();
      const st = await runScan("ALL", (s) => console.log("[scan]", s), { skipUpdatedSince: cutoff });
      console.log(`[scheduler] scan done: ${st.done - st.failed}/${st.total} ok, ${st.failed} failed, ${Math.round((Date.now() - t) / 60000)} min`);
    }
    // reputable companies near their bottom are a buy zone now (no "Giảm sâu", no waiting): rescore rows from before that
    const stale = listScores().filter((r) => (r.zone === "RISKY_BOTTOM" || r.zone === "NEAR_BOTTOM") && r.reputable);
    for (const r of stale) {
      const b = await getStockBundle(r.code).catch(() => null);
      const a = b && analyze(b);
      if (b && a) persistScore(b, a);
    }
    if (stale.length) console.log(`[scheduler] rescored ${stale.length} reputable deep drops`);
    // alerts go out once the scan is finished, so each user gets one message per session
    if ((mailEnabled() || botEnabled()) && !scanStatus().running && !usScanStatus().running) {
      const n = await dispatchAlerts({ mail: mailEnabled() ? sendMail : undefined, telegram: botEnabled() ? telegramSender() : undefined });
      if (n) console.log(`[scheduler] sent ${n} alert messages`);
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

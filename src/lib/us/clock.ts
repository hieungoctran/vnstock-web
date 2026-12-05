// New York market clock, usable on both server and client.
const DAY_MS = 86400e3;

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});
export function nyParts(now: number) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), h: (+p.hour % 24) + +p.minute / 60, ymd: `${p.year}-${p.month}-${p.day}` };
}

/** New York offset from UTC in seconds at `t` (epoch seconds): −14400 in summer, −18000 in winter. */
export function nyOffsetSec(t: number): number {
  const d = new Date(t * 1000);
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return Math.round((asUtc - Math.floor(d.getTime() / 60e3) * 60e3) / 1000);
}

/** Regular session Mon–Fri 9:30–16:00 New York time (holidays not modelled). */
export function usMarketOpenNow(now = Date.now()): boolean {
  const { dow, h } = nyParts(now);
  return dow >= 1 && dow <= 5 && h >= 9.5 && h < 16;
}

/** Latest Mon–Fri 16:15 New York time that is not in the future (epoch ms). */
export function lastUsCloseCutoff(now = Date.now()): number {
  for (let back = 0; back < 8; back++) {
    let t = now - back * DAY_MS;
    const { dow, h } = nyParts(t);
    t -= (h - (16 + 15 / 60)) * 3600e3 + (t % 60e3);
    if (dow >= 1 && dow <= 5 && t <= now) return t;
  }
  return now - 7 * DAY_MS;
}

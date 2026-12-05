// End-of-day alerts: the zone / signal changes of watched stocks, sent by email and/or Telegram.
import { pf } from "./format";
import { nyParts } from "./us/clock";
import { isUsKey, keyCode, keyHref, keyPrice } from "./watchKey";
import type { Mailer } from "./mail";
import { ZONE_LABEL, type Zone } from "./scoring/zone";
import { markSent, setChannel, unsentEvents, watchersOf, type SignalEvent } from "./users";

export const SITE_URL = (process.env.PUBLIC_URL ?? "https://vnstocklens.up.railway.app").replace(/\/$/, "");

export const SIGNAL_VI: Record<string, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Theo dõi" };
export const KIND_VI: Record<SignalEvent["kind"], string> = { zone: "Vùng giá", short: "Ngắn hạn", long: "Dài hạn" };
export const zoneVi = (z: string | null) => (z ? ZONE_LABEL[z as Zone] ?? z : "—");
export const eventLabel = (e: Pick<SignalEvent, "kind">, v: string | null) =>
  e.kind === "zone" ? zoneVi(v) : SIGNAL_VI[v ?? ""] ?? v ?? "—";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function grouped(events: SignalEvent[]) {
  const by = new Map<string, SignalEvent[]>();
  for (const e of events) (by.get(e.code) ?? by.set(e.code, []).get(e.code)!).push(e);
  return by;
}
/** Session date (dd/mm) of the latest event: Vietnam date, or New York date for US stocks (their close is at night in Vietnam). */
const sessionDay = (events: SignalEvent[]) => {
  const e = events.reduce((a, b) => (b.at > a.at ? b : a));
  const ymd = isUsKey(e.code) ? nyParts(e.at).ymd : new Date(e.at + 7 * 3600e3).toISOString().slice(0, 10);
  return ymd.split("-").reverse().slice(0, 2).join("/");
};
const label = (k: string) => (isUsKey(k) ? `${keyCode(k)} (Mỹ)` : k);

/** Telegram (HTML parse mode) */
export function alertTelegram(events: SignalEvent[]): string {
  const parts = [`🔔 <b>Cập nhật tín hiệu</b> · phiên ${sessionDay(events)}`];
  for (const [code, evs] of grouped(events)) {
    const last = evs.at(-1)!;
    parts.push([
      `<b>${label(code)}</b> ${keyPrice(code, last.close)} (${pf(last.change_pct, 1, true)})`,
      ...evs.map((e) => `• ${KIND_VI[e.kind]}: ${eventLabel(e, e.prev)} → <b>${eventLabel(e, e.next)}</b>`),
      `<a href="${SITE_URL}${keyHref(code)}">Xem chi tiết ${keyCode(code)}</a>`,
    ].join("\n"));
  }
  parts.push("<i>Công cụ tham khảo, không phải khuyến nghị đầu tư. Tắt cảnh báo Telegram: /tat</i>");
  return parts.join("\n\n");
}

export function alertEmail(events: SignalEvent[]): { subject: string; html: string; text: string } {
  const by = grouped(events);
  const codes = [...by.keys()];
  const day = sessionDay(events);
  const subject = `[VN Stock Lens] ${codes.slice(0, 4).map(keyCode).join(", ")}${codes.length > 4 ? ` +${codes.length - 4}` : ""}: thay đổi tín hiệu phiên ${day}`;
  const color = (e: SignalEvent, v: string | null) =>
    v === "BUY" || v === "BUY_ZONE" || v === "NEAR_BOTTOM" ? "#16a34a" : v === "SELL" || v === "SELL_ZONE" || v === "NEAR_TOP" ? "#dc2626" : "#334155";
  const blocks = [...by].map(([code, evs]) => {
    const last = evs.at(-1)!;
    const rows = evs.map((e) =>
      `<tr><td style="padding:2px 12px 2px 0;color:#64748b">${KIND_VI[e.kind]}</td><td>${esc(eventLabel(e, e.prev))} → <b style="color:${color(e, e.next)}">${esc(eventLabel(e, e.next))}</b></td></tr>`).join("");
    return `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin:0 0 12px">
      <div style="font-size:16px"><a href="${SITE_URL}${keyHref(code)}" style="color:#0f172a;font-weight:700;text-decoration:none">${label(code)}</a>
        <span style="color:#334155">${keyPrice(code, last.close)}</span>
        <span style="color:${last.change_pct >= 0 ? "#16a34a" : "#dc2626"}">${pf(last.change_pct, 1, true)}</span></div>
      <table style="margin-top:6px;font-size:14px;border-collapse:collapse">${rows}</table>
      <a href="${SITE_URL}${keyHref(code)}" style="display:inline-block;margin-top:8px;font-size:13px;color:#2563eb">Xem chi tiết ${keyCode(code)} →</a>
    </div>`;
  }).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#0f172a">
    <h2 style="font-size:18px;margin:0 0 4px">Cập nhật tín hiệu phiên ${day}</h2>
    <p style="margin:0 0 14px;color:#64748b;font-size:13px">Các mã bạn theo dõi vừa đổi vùng giá hoặc tín hiệu sau phiên.</p>
    ${blocks}
    <p style="font-size:12px;color:#94a3b8;margin-top:16px">Công cụ tham khảo dựa trên luật chấm điểm tự động, không phải khuyến nghị đầu tư.<br>
    Quản lý danh sách hoặc tắt email cảnh báo: <a href="${SITE_URL}/theo-doi" style="color:#2563eb">${SITE_URL.replace(/^https?:\/\//, "")}/theo-doi</a></p>
  </div>`;
  const text = [`Cập nhật tín hiệu phiên ${day}`, "",
    ...[...by].flatMap(([code, evs]) => [
      `${label(code)} ${keyPrice(code, evs.at(-1)!.close)} (${pf(evs.at(-1)!.change_pct, 1, true)})`,
      ...evs.map((e) => `- ${KIND_VI[e.kind]}: ${eventLabel(e, e.prev)} -> ${eventLabel(e, e.next)}`),
      `${SITE_URL}${keyHref(code)}`, "",
    ]),
    `Tắt email cảnh báo: ${SITE_URL}/theo-doi`].join("\n");
  return { subject, html, text };
}

export class SendError extends Error {
  /** the recipient cannot receive any more (e.g. blocked the bot) */
  constructor(msg: string, public permanent = false) { super(msg); }
}

export interface Senders {
  mail?: Mailer;
  telegram?: (chatId: number, html: string) => Promise<void>;
}

const MAX_EVENT_AGE_MS = 3 * 86400e3;

/** Send pending changes to everyone watching those stocks, on each channel they enabled. Returns messages sent. */
export async function dispatchAlerts(s: Senders): Promise<number> {
  const all = unsentEvents();
  if (!all.length) return 0;
  // after a long outage, do not flood users with stale changes
  const events = all.filter((e) => e.at >= Date.now() - MAX_EVENT_AGE_MS);
  let sent = 0;
  for (const { user, codes } of watchersOf([...new Set(events.map((e) => e.code))])) {
    const evs = events.filter((e) => codes.includes(e.code));
    if (s.mail && user.alert_email && user.email) {
      try { await s.mail({ to: user.email, ...alertEmail(evs) }); sent++; }
      catch (e) { console.error("[alerts] email", user.id, e); }
    }
    if (s.telegram && user.alert_tg && user.tg_id != null) {
      try { await s.telegram(user.tg_id, alertTelegram(evs)); sent++; }
      catch (e) {
        if (e instanceof SendError && e.permanent) setChannel(user.id, "tg", false);
        else console.error("[alerts] telegram", user.id, e);
      }
    }
    await new Promise((r) => setTimeout(r, 50)); // gentle on SMTP and Telegram limits
  }
  markSent(all.map((e) => e.id));
  return sent;
}

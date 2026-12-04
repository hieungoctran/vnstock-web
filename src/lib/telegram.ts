// Telegram bot: sign-in confirmation, watchlist commands and end-of-day alerts.
// Enabled when TELEGRAM_BOT_TOKEN is set. The server long-polls for updates (no public webhook needed);
// set TELEGRAM_POLL=0 on a second server that shares the token, since only one poller may run.
import { getScore, type ScoreRow } from "./cache";
import { nf, pf } from "./format";
import { getStockList } from "./providers";
import { ZONE_LABEL, type Zone } from "./scoring/zone";
import {
  addWatch, confirmLogin, getLoginRequest, listWatch, markSent, removeWatch, setAlerts, unsentEvents,
  upsertTelegramUser, watchersOf, watchLimit, type SignalEvent, type User,
} from "./users";

const API = process.env.TELEGRAM_API ?? "https://api.telegram.org";
const token = () => process.env.TELEGRAM_BOT_TOKEN;
export const botEnabled = () => !!token();
export const SITE_URL = (process.env.PUBLIC_URL ?? "https://vnstocklens.up.railway.app").replace(/\/$/, "");

export type Call = (method: string, params: Record<string, unknown>) => Promise<unknown>;

export class TelegramError extends Error {
  constructor(public code: number, msg: string) { super(msg); }
}

export const callTelegram: Call = async (method, params) => {
  const t = token();
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`${API}/bot${t}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(method === "getUpdates" ? 40_000 : 15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: unknown; description?: string; error_code?: number };
  if (!j.ok) throw new TelegramError(j.error_code ?? res.status, `${method}: ${j.description ?? res.status}`);
  return j.result;
};

let username: string | null = null;
export async function botUsername(call: Call = callTelegram): Promise<string> {
  if (!username) username = ((await call("getMe", {})) as { username: string }).username;
  return username;
}

// ---------- text ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SIGNAL_VI: Record<string, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Theo dõi" };
const zoneVi = (z: string | null) => (z ? ZONE_LABEL[z as Zone] ?? z : "—");
const KIND_VI: Record<SignalEvent["kind"], string> = { zone: "Vùng giá", short: "Ngắn hạn", long: "Dài hạn" };
const label = (e: Pick<SignalEvent, "kind">, v: string | null) => (e.kind === "zone" ? zoneVi(v) : SIGNAL_VI[v ?? ""] ?? v ?? "—");

const HELP = [
  "<b>Các lệnh</b>",
  "/them FPT VNM — thêm mã vào danh sách theo dõi",
  "/xoa FPT — bỏ theo dõi",
  "/ds — danh sách và trạng thái hiện tại",
  "/tat, /bat — tắt / bật cảnh báo",
  "",
  "Bot nhắn cho bạn sau mỗi phiên khi một mã bạn theo dõi đổi vùng giá (đáy / đỉnh) hoặc đổi tín hiệu ngắn hạn, dài hạn.",
].join("\n");

function statusLine(code: string, s: ScoreRow | undefined) {
  if (!s) return `<b>${code}</b> — chưa có dữ liệu`;
  return `<b>${code}</b> ${nf(s.close)} (${pf(s.change_pct, 1, true)}) · ${zoneVi(s.zone)} · NH: ${SIGNAL_VI[s.short_signal] ?? s.short_signal} · DH: ${SIGNAL_VI[s.long_signal] ?? s.long_signal}`;
}

/** Alert text for one user: every change of the stocks they watch, grouped by stock. */
export function alertMessage(events: SignalEvent[]): string {
  const by = new Map<string, SignalEvent[]>();
  for (const e of events) (by.get(e.code) ?? by.set(e.code, []).get(e.code)!).push(e);
  const day = new Date(Math.max(...events.map((e) => e.at)) + 7 * 3600e3).toISOString().slice(0, 10).split("-").reverse().slice(0, 2).join("/");
  const parts = [`🔔 <b>Cập nhật tín hiệu</b> · phiên ${day}`];
  for (const [code, evs] of by) {
    const last = evs.at(-1)!;
    const lines = evs.map((e) => `• ${KIND_VI[e.kind]}: ${label(e, e.prev)} → <b>${label(e, e.next)}</b>`);
    parts.push([`<b>${code}</b> ${nf(last.close)} (${pf(last.change_pct, 1, true)})`, ...lines, `<a href="${SITE_URL}/co-phieu/${code}">Xem chi tiết ${code}</a>`].join("\n"));
  }
  parts.push("<i>Công cụ tham khảo, không phải khuyến nghị đầu tư. Tắt cảnh báo: /tat</i>");
  return parts.join("\n\n");
}

// ---------- updates ----------

interface TgUser { id: number; username?: string; first_name?: string; last_name?: string }
export interface Update {
  update_id: number;
  message?: { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string };
  callback_query?: { id: string; from: TgUser; data?: string; message?: { message_id: number; chat: { id: number } } };
}

export interface BotDeps {
  call: Call;
  /** true if the code is a listed stock */
  isListed: (code: string) => Promise<boolean>;
  score: (code: string) => ScoreRow | undefined;
}

const defaultDeps = (): BotDeps => ({
  call: callTelegram,
  isListed: async (c) => (await getStockList()).some((s) => s.code === c),
  score: getScore,
});

const reply = (d: BotDeps, chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  d.call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

const codesIn = (args: string) => [...new Set(args.toUpperCase().split(/[\s,;]+/).filter((x) => /^[A-Z0-9]{3,10}$/.test(x)))];

async function addCodes(d: BotDeps, u: User, codes: string[]): Promise<string> {
  if (!codes.length) return "Gõ kèm mã cổ phiếu, ví dụ: /them FPT VNM";
  const out: string[] = [];
  for (const c of codes) {
    if (!(await d.isListed(c))) { out.push(`${c}: không tìm thấy mã này`); continue; }
    const r = addWatch(u, c);
    if (r === "limit") {
      out.push(`${c}: đã đủ ${watchLimit(u)} mã của gói miễn phí. Bỏ bớt một mã bằng /xoa, hoặc nâng cấp Premium để theo dõi không giới hạn.`);
      break;
    }
    out.push(r === "added" ? `✅ Đã thêm ${c}` : `${c}: đã có trong danh sách`);
  }
  return out.join("\n");
}

export async function handleUpdate(up: Update, deps: Partial<BotDeps> = {}): Promise<void> {
  const d = { ...defaultDeps(), ...deps };

  const cb = up.callback_query;
  if (cb) {
    const m = /^login:(.+)$/.exec(cb.data ?? "");
    if (!m) { await d.call("answerCallbackQuery", { callback_query_id: cb.id }); return; }
    const u = upsertTelegramUser(cb.from);
    const ok = confirmLogin(m[1], u.id);
    await d.call("answerCallbackQuery", { callback_query_id: cb.id, text: ok ? "Đã đăng nhập" : "Liên kết đã hết hạn" });
    if (cb.message) {
      await d.call("editMessageText", {
        chat_id: cb.message.chat.id, message_id: cb.message.message_id, parse_mode: "HTML",
        text: ok ? "✅ Đã đăng nhập. Quay lại trang web, trang sẽ tự chuyển trong vài giây."
          : "Liên kết đăng nhập đã hết hạn hoặc đã dùng. Bấm Đăng nhập lại trên trang web.",
      });
    }
    return;
  }

  const msg = up.message;
  if (!msg?.text || !msg.from || msg.chat.type !== "private") return;
  const chat = msg.chat.id;
  const u = upsertTelegramUser(msg.from);
  const [rawCmd, ...rest] = msg.text.trim().split(/\s+/);
  const cmd = rawCmd.toLowerCase().replace(/@.*$/, "");
  const args = rest.join(" ");

  switch (cmd) {
    case "/start": {
      const login = /^login_(.+)$/.exec(args);
      if (login) {
        const r = getLoginRequest(login[1]);
        if (!r || r.consumed || r.user_id != null) {
          await reply(d, chat, "Liên kết đăng nhập đã hết hạn hoặc đã dùng. Bấm Đăng nhập lại trên trang web.");
          return;
        }
        await reply(d, chat,
          `Mã xác nhận: <b>${r.code}</b>\n\nKiểm tra mã này trùng với mã đang hiện trên trang web rồi bấm Xác nhận.\nNếu bạn không vừa bấm đăng nhập trên VN Stock Lens, hãy bỏ qua tin nhắn này.`,
          { reply_markup: { inline_keyboard: [[{ text: "Xác nhận đăng nhập", callback_data: `login:${r.nonce}` }]] } });
        return;
      }
      await reply(d, chat, `Chào ${esc(u.name)}! Đây là bot cảnh báo của <a href="${SITE_URL}">VN Stock Lens</a>.\n\n${HELP}`);
      return;
    }
    case "/them": case "/add":
      await reply(d, chat, await addCodes(d, u, codesIn(args)));
      return;
    case "/xoa": case "/remove": {
      const codes = codesIn(args);
      if (!codes.length) { await reply(d, chat, "Gõ kèm mã muốn bỏ, ví dụ: /xoa FPT"); return; }
      await reply(d, chat, codes.map((c) => (removeWatch(u.id, c) ? `Đã bỏ ${c}` : `${c}: không có trong danh sách`)).join("\n"));
      return;
    }
    case "/ds": case "/list": {
      const list = listWatch(u.id);
      const lim = watchLimit(u);
      await reply(d, chat, list.length
        ? [`<b>Đang theo dõi ${list.length}${Number.isFinite(lim) ? `/${lim}` : ""} mã</b>${u.alerts_on ? "" : " (cảnh báo đang tắt, bật lại: /bat)"}`, ...list.map((c) => statusLine(c, d.score(c)))].join("\n")
        : "Danh sách đang trống. Thêm mã bằng /them FPT");
      return;
    }
    case "/tat": case "/off":
      setAlerts(u.id, false);
      await reply(d, chat, "Đã tắt cảnh báo. Bật lại: /bat");
      return;
    case "/bat": case "/on":
      setAlerts(u.id, true);
      await reply(d, chat, "Đã bật cảnh báo.");
      return;
    case "/help": case "/trogiup":
      await reply(d, chat, HELP);
      return;
    default:
      await reply(d, chat, codesIn(msg.text).length && !msg.text.startsWith("/")
        ? `Muốn theo dõi mã này? Gõ /them ${codesIn(msg.text).join(" ")}`
        : HELP);
  }
}

// ---------- alerts ----------

const MAX_EVENT_AGE_MS = 3 * 86400e3;

/** Send the pending signal changes to the users watching those stocks. Returns messages sent. */
export async function dispatchAlerts(call: Call = callTelegram): Promise<number> {
  const all = unsentEvents();
  if (!all.length) return 0;
  // after a long outage, do not flood users with stale changes
  const events = all.filter((e) => e.at >= Date.now() - MAX_EVENT_AGE_MS);
  const codes = [...new Set(events.map((e) => e.code))];
  let sent = 0;
  for (const { user, codes: mine } of watchersOf(codes)) {
    const evs = events.filter((e) => mine.includes(e.code));
    try {
      await call("sendMessage", { chat_id: user.tg_id, text: alertMessage(evs), parse_mode: "HTML", disable_web_page_preview: true });
      sent++;
    } catch (e) {
      // 403: the user blocked the bot; stop trying until they come back
      if (e instanceof TelegramError && e.code === 403) setAlerts(user.id, false);
      else console.error("[alerts] send", user.id, e);
    }
    await new Promise((r) => setTimeout(r, 50)); // stay far below Telegram's 30 msg/s
  }
  markSent(all.map((e) => e.id));
  return sent;
}

// ---------- polling ----------

export function startBot() {
  const g = globalThis as unknown as { __botStarted?: boolean };
  if (!botEnabled() || process.env.TELEGRAM_POLL === "0" || g.__botStarted) return;
  g.__botStarted = true;
  (async () => {
    try {
      await callTelegram("deleteWebhook", {});
      await callTelegram("setMyCommands", {
        commands: [
          { command: "ds", description: "Danh sách theo dõi" },
          { command: "them", description: "Thêm mã, ví dụ /them FPT" },
          { command: "xoa", description: "Bỏ theo dõi, ví dụ /xoa FPT" },
          { command: "tat", description: "Tắt cảnh báo" },
          { command: "bat", description: "Bật cảnh báo" },
          { command: "help", description: "Hướng dẫn" },
        ],
      });
      console.log(`[bot] polling as @${await botUsername()}`);
    } catch (e) {
      console.error("[bot] setup", e);
    }
    let offset = 0;
    for (;;) {
      try {
        const ups = (await callTelegram("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] })) as Update[];
        for (const up of ups) {
          offset = up.update_id + 1;
          await handleUpdate(up).catch((e) => console.error("[bot] update", e));
        }
      } catch (e) {
        console.error("[bot] poll", e instanceof Error ? e.message : e);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();
}

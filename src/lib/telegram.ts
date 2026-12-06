// Optional Telegram bot: a signed-in user links it from the "Theo dõi" page to get alerts there too,
// and can manage the watchlist with commands. Enabled when TELEGRAM_BOT_TOKEN is set. The server long-polls
// for updates (no public webhook needed); set TELEGRAM_POLL=0 on a second server sharing the token.
import { esc, SendError, SIGNAL_VI, SITE_URL, zoneVi } from "./alerts";
import { getScore, type ScoreRow } from "./cache";
import { nf, pf } from "./format";
import { getStockList } from "./providers";
import { addWatch, getUserByTelegram, linkTelegram, listWatch, removeWatch, setChannel, watchLimit, type User } from "./users";

const API = process.env.TELEGRAM_API ?? "https://api.telegram.org";
const token = () => process.env.TELEGRAM_BOT_TOKEN;
export const botEnabled = () => !!token();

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

/** Alert sender for alerts.ts: 403 (user blocked the bot) is permanent. */
export const telegramSender = (call: Call = callTelegram) => async (chatId: number, html: string) => {
  try {
    await call("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  } catch (e) {
    throw new SendError(String(e), e instanceof TelegramError && e.code === 403);
  }
};

// ---------- commands ----------

const HELP = [
  "<b>Các lệnh</b>",
  "/them FPT VNM — thêm mã vào danh sách theo dõi",
  "/xoa FPT — bỏ theo dõi",
  "/ds — danh sách và trạng thái hiện tại",
  "/tat, /bat — tắt / bật cảnh báo qua Telegram",
  "",
  "Sau mỗi phiên, bot nhắn khi một mã bạn theo dõi đổi vùng giá (đáy / đỉnh) hoặc đổi tín hiệu ngắn hạn, dài hạn.",
].join("\n");

const NOT_LINKED = `Bot chưa được kết nối với tài khoản nào. Đăng nhập bằng Google tại <a href="${SITE_URL}/theo-doi">Chungkhoan247</a>, rồi bấm <b>Kết nối Telegram</b> ở trang Theo dõi.`;

function statusLine(code: string, s: ScoreRow | undefined) {
  if (!s) return `<b>${code}</b> — chưa có dữ liệu`;
  return `<b>${code}</b> ${nf(s.close)} (${pf(s.change_pct, 1, true)}) · ${zoneVi(s.zone)} · NH: ${SIGNAL_VI[s.short_signal] ?? s.short_signal} · DH: ${SIGNAL_VI[s.long_signal] ?? s.long_signal}`;
}

const maskEmail = (e: string | null) => (e ? e.replace(/^(.{2}).*(@.*)$/, "$1…$2") : "");

interface TgUser { id: number; username?: string; first_name?: string }
export interface Update {
  update_id: number;
  message?: { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string };
}

export interface BotDeps {
  call: Call;
  isListed: (code: string) => Promise<boolean>;
  score: (code: string) => ScoreRow | undefined;
}

const defaultDeps = (): BotDeps => ({
  call: callTelegram,
  isListed: async (c) => (await getStockList()).some((s) => s.code === c),
  score: getScore,
});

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
  const msg = up.message;
  if (!msg?.text || !msg.from || msg.chat.type !== "private") return;
  const chat = msg.chat.id;
  const reply = (text: string) =>
    d.call("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true });
  const [rawCmd, ...rest] = msg.text.trim().split(/\s+/);
  const cmd = rawCmd.toLowerCase().replace(/@.*$/, "");
  const args = rest.join(" ");

  if (cmd === "/start") {
    const link = /^link_(.+)$/.exec(args);
    if (link) {
      const u = linkTelegram(link[1], msg.from);
      await reply(u
        ? `✅ Đã kết nối với tài khoản <b>${esc(maskEmail(u.email) || u.name)}</b>. Từ giờ bot sẽ nhắn cảnh báo cho bạn ở đây.\n\n${HELP}`
        : "Liên kết kết nối đã hết hạn hoặc đã dùng. Bấm Kết nối Telegram lại ở trang Theo dõi trên web.");
      return;
    }
  }

  const u = getUserByTelegram(msg.from.id);
  if (!u) { await reply(NOT_LINKED); return; }

  switch (cmd) {
    case "/start": case "/help": case "/trogiup":
      await reply(HELP);
      return;
    case "/them": case "/add":
      await reply(await addCodes(d, u, codesIn(args)));
      return;
    case "/xoa": case "/remove": {
      const codes = codesIn(args);
      await reply(codes.length
        ? codes.map((c) => (removeWatch(u.id, c) ? `Đã bỏ ${c}` : `${c}: không có trong danh sách`)).join("\n")
        : "Gõ kèm mã muốn bỏ, ví dụ: /xoa FPT");
      return;
    }
    case "/ds": case "/list": {
      const list = listWatch(u.id);
      const lim = watchLimit(u);
      await reply(list.length
        ? [`<b>Đang theo dõi ${list.length}${Number.isFinite(lim) ? `/${lim}` : ""} mã</b>${u.alert_tg ? "" : " (cảnh báo Telegram đang tắt, bật lại: /bat)"}`, ...list.map((c) => statusLine(c, d.score(c)))].join("\n")
        : "Danh sách đang trống. Thêm mã bằng /them FPT");
      return;
    }
    case "/tat": case "/off":
      setChannel(u.id, "tg", false);
      await reply("Đã tắt cảnh báo qua Telegram. Bật lại: /bat");
      return;
    case "/bat": case "/on":
      setChannel(u.id, "tg", true);
      await reply("Đã bật cảnh báo qua Telegram.");
      return;
    default:
      await reply(codesIn(msg.text).length && !msg.text.startsWith("/")
        ? `Muốn theo dõi mã này? Gõ /them ${codesIn(msg.text).join(" ")}`
        : HELP);
  }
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
          { command: "tat", description: "Tắt cảnh báo Telegram" },
          { command: "bat", description: "Bật cảnh báo Telegram" },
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
        const ups = (await callTelegram("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] })) as Update[];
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

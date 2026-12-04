// Accounts, Telegram sign-in, watchlist and alerts, against a throwaway SQLite file.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ScoreRow } from "@/lib/cache";

const DB = path.join(__dirname, "..", "data", `test-alerts-${process.pid}.db`);
process.env.VNSTOCK_DB = DB;

type Users = typeof import("@/lib/users");
type Tg = typeof import("@/lib/telegram");
let users: Users, tg: Tg;

beforeAll(async () => {
  users = await import("@/lib/users");
  tg = await import("@/lib/telegram");
});
afterAll(async () => {
  (await import("@/lib/cache")).closeDb();
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) fs.rmSync(f, { force: true });
});

/** fake Telegram API that records calls */
function fake(fail?: (m: string, p: Record<string, unknown>) => Error | undefined) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const call = async (method: string, params: Record<string, unknown>) => {
    const e = fail?.(method, params);
    if (e) throw e;
    calls.push({ method, params });
    return true;
  };
  return { calls, call, texts: () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.params.text)) };
}
const deps = (call: Parameters<Tg["handleUpdate"]>[1] extends infer D ? (D extends { call?: infer C } ? C : never) : never) => ({
  call, isListed: async (c: string) => c !== "XXX", score: () => undefined,
});
let upd = 1;
const msg = (from: number, text: string) => ({ update_id: upd++, message: { message_id: upd, chat: { id: from, type: "private" }, from: { id: from, first_name: `U${from}` }, text } });
const row = (code: string, zone: string, short = "HOLD", long = "HOLD"): ScoreRow => ({
  code, floor: "HOSE", name: code, industry: null, close: 50, change_pct: 0.02, avg_value: 1e10, short_score: 0,
  short_signal: short, long_score: 0, long_signal: long, pe: null, pb: null, roe: null, zone, zone_score: 0, updated_at: Date.now(),
});

describe("diffScore", () => {
  it("ignores the first score and unknown zones", () => {
    expect(users.diffScore(undefined, row("AAA", "BUY_ZONE"))).toEqual([]);
    expect(users.diffScore({ ...row("AAA", "x"), zone: null }, row("AAA", "BUY_ZONE"))).toEqual([]);
  });
  it("reports zone and signal changes", () => {
    const d = users.diffScore(row("AAA", "NEAR_BOTTOM", "HOLD", "BUY"), row("AAA", "BUY_ZONE", "BUY", "BUY"));
    expect(d.map((x) => x.kind)).toEqual(["zone", "short"]);
  });
});

describe("sign-in through the bot", () => {
  it("confirms with the code, then hands out one session", async () => {
    const f = fake();
    const { nonce, code } = users.createLoginRequest();
    expect(users.claimLogin(nonce)).toEqual({ status: "pending" });

    await tg.handleUpdate(msg(1001, `/start login_${nonce}`), deps(f.call));
    expect(f.texts()[0]).toContain(code);
    const kb = (f.calls[0].params.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard[0][0];
    expect(kb.callback_data).toBe(`login:${nonce}`);
    expect(users.claimLogin(nonce)).toEqual({ status: "pending" }); // opening the link alone does not sign in

    await tg.handleUpdate({ update_id: upd++, callback_query: { id: "cb", from: { id: 1001, first_name: "An" }, data: kb.callback_data, message: { message_id: 5, chat: { id: 1001 } } } }, deps(f.call));
    const r = users.claimLogin(nonce);
    expect(r.status).toBe("ok");
    const u = users.getUserBySession((r as { token: string }).token);
    expect(u?.tg_id).toBe(1001);
    expect(users.claimLogin(nonce)).toEqual({ status: "expired" }); // single use
  });

  it("does not let a second account confirm the same request", () => {
    const { nonce } = users.createLoginRequest();
    const a = users.upsertTelegramUser({ id: 2001, first_name: "A" });
    const b = users.upsertTelegramUser({ id: 2002, first_name: "B" });
    expect(users.confirmLogin(nonce, a.id)).toBe(true);
    expect(users.confirmLogin(nonce, b.id)).toBe(false);
    expect(users.confirmLogin("nope", a.id)).toBe(false);
  });

  it("rejects unknown session tokens", () => {
    expect(users.getUserBySession("bogus")).toBeUndefined();
    expect(users.getUserBySession(undefined)).toBeUndefined();
  });
});

describe("watchlist commands", () => {
  it("adds up to the free limit and rejects unknown codes", async () => {
    const f = fake();
    await tg.handleUpdate(msg(3001, "/them fpt XXX vnm hpg mwg"), deps(f.call));
    const u = users.getUserByTelegram(3001)!;
    expect(users.listWatch(u.id)).toEqual(["FPT", "VNM", "HPG"]);
    expect(f.texts()[0]).toMatch(/XXX: không tìm thấy/);
    expect(f.texts()[0]).toMatch(/MWG: đã đủ 3 mã/);

    await tg.handleUpdate(msg(3001, "/xoa VNM"), deps(f.call));
    expect(users.listWatch(u.id)).toEqual(["FPT", "HPG"]);
    await tg.handleUpdate(msg(3001, "/tat"), deps(f.call));
    expect(users.getUserByTelegram(3001)!.alerts_on).toBe(0);
    await tg.handleUpdate(msg(3001, "/bat"), deps(f.call));
    expect(users.getUserByTelegram(3001)!.alerts_on).toBe(1);
  });
});

describe("alerts", () => {
  it("sends each watcher one message with the changes of their stocks", async () => {
    const watcher = users.upsertTelegramUser({ id: 4001, first_name: "W" });
    const muted = users.upsertTelegramUser({ id: 4002, first_name: "M" });
    const other = users.upsertTelegramUser({ id: 4003, first_name: "O" });
    users.addWatch(watcher, "ZZA"); users.addWatch(watcher, "ZZB");
    users.addWatch(muted, "ZZA"); users.setAlerts(muted.id, false);
    users.addWatch(other, "ZZC");

    // first end-of-day state: nothing to report
    for (const c of ["ZZA", "ZZB", "ZZC"]) expect(users.recordChanges(row(c, "NEUTRAL"))).toBe(0);
    expect(users.recordChanges(row("ZZA", "NEUTRAL"))).toBe(0); // unchanged
    expect(users.recordChanges(row("ZZA", "BUY_ZONE", "BUY"))).toBe(2);
    expect(users.recordChanges(row("ZZB", "NEAR_TOP"))).toBe(1);

    const f = fake();
    expect(await tg.dispatchAlerts(f.call)).toBe(1);
    expect(f.calls[0].params.chat_id).toBe(4001);
    const text = f.texts()[0];
    expect(text).toContain("<b>ZZA</b>");
    expect(text).toContain("Trung tính → <b>Vùng mua</b>");
    expect(text).toContain("Theo dõi → <b>Mua</b>");
    expect(text).toContain("<b>ZZB</b>");
    expect(users.unsentEvents()).toEqual([]);
    expect(await tg.dispatchAlerts(f.call)).toBe(0);
  });

  it("turns alerts off for a user who blocked the bot", async () => {
    const u = users.upsertTelegramUser({ id: 5001, first_name: "B" });
    users.addWatch(u, "ZZD");
    users.recordChanges(row("ZZD", "NEUTRAL"));
    users.recordChanges(row("ZZD", "SELL_ZONE"));
    const f = fake((m) => (m === "sendMessage" ? new tg.TelegramError(403, "blocked") : undefined));
    expect(await tg.dispatchAlerts(f.call)).toBe(0);
    expect(users.getUserByTelegram(5001)!.alerts_on).toBe(0);
    expect(users.unsentEvents()).toEqual([]);
  });
});

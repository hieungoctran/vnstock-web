// Accounts (Google), Telegram linking, watchlist and alerts, against a throwaway SQLite file.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ScoreRow } from "@/lib/cache";
import type { Mail } from "@/lib/mail";
import type { Call } from "@/lib/telegram";

const DB = path.join(__dirname, "..", "data", `test-alerts-${process.pid}.db`);
process.env.VNSTOCK_DB = DB;

let users: typeof import("@/lib/users");
let tg: typeof import("@/lib/telegram");
let alerts: typeof import("@/lib/alerts");
let google: typeof import("@/lib/google");

beforeAll(async () => {
  users = await import("@/lib/users");
  tg = await import("@/lib/telegram");
  alerts = await import("@/lib/alerts");
  google = await import("@/lib/google");
});
afterAll(async () => {
  (await import("@/lib/cache")).closeDb();
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) fs.rmSync(f, { force: true });
});

/** fake Telegram API that records calls */
function fakeTg() {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const call = async (method: string, params: Record<string, unknown>) => { calls.push({ method, params }); return true; };
  return { call, texts: () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.params.text)) };
}
const deps = (call: Call) => ({ call, isListed: async (c: string) => c !== "XXX", score: () => undefined });
let upd = 1;
const msg = (from: number, text: string) =>
  ({ update_id: upd++, message: { message_id: upd, chat: { id: from, type: "private" }, from: { id: from, username: `u${from}` }, text } });
const row = (code: string, zone: string, short = "HOLD", long = "HOLD"): ScoreRow => ({
  code, floor: "HOSE", name: code, industry: null, close: 50, change_pct: 0.02, avg_value: 1e10, short_score: 0,
  short_signal: short, long_score: 0, long_signal: long, pe: null, pb: null, roe: null, zone, zone_score: 0, updated_at: Date.now(),
});
const jwt = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
let n = 0;
const gUser = (name = "Test") => users.upsertGoogleUser({ sub: `sub-${++n}`, email: `user${n}@gmail.com`, name });

describe("Google ID token", () => {
  const ok = { iss: "https://accounts.google.com", aud: "cid", exp: Date.now() / 1000 + 60, sub: "123", email: "An@Gmail.com", email_verified: true, name: "An" };
  it("accepts a valid token and lowercases the email", () => {
    expect(google.checkIdToken(jwt(ok), "cid")).toEqual({ sub: "123", email: "an@gmail.com", name: "An" });
  });
  it("rejects wrong audience, issuer, expiry or unverified email", () => {
    expect(() => google.checkIdToken(jwt({ ...ok, aud: "other" }), "cid")).toThrow();
    expect(() => google.checkIdToken(jwt({ ...ok, iss: "https://evil.example" }), "cid")).toThrow();
    expect(() => google.checkIdToken(jwt({ ...ok, exp: 1 }), "cid")).toThrow();
    expect(() => google.checkIdToken(jwt({ ...ok, email_verified: false }), "cid")).toThrow();
  });
  it("only redirects to same-site paths after sign-in", () => {
    expect(google.safeNext("/co-phieu/FPT")).toBe("/co-phieu/FPT");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", undefined]) expect(google.safeNext(bad)).toBe("/theo-doi");
  });
});

describe("accounts and sessions", () => {
  it("keeps one account per Google id and updates the email", () => {
    const a = users.upsertGoogleUser({ sub: "same", email: "old@gmail.com", name: "A" });
    const b = users.upsertGoogleUser({ sub: "same", email: "new@gmail.com", name: "A" });
    expect(b.id).toBe(a.id);
    expect(b.email).toBe("new@gmail.com");
    expect(b.alert_email).toBe(1);
  });
  it("resolves sessions and rejects unknown tokens", () => {
    const u = gUser();
    const t = users.createSession(u.id);
    expect(users.getUserBySession(t)?.id).toBe(u.id);
    users.deleteSession(t);
    expect(users.getUserBySession(t)).toBeUndefined();
    expect(users.getUserBySession("bogus")).toBeUndefined();
  });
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

describe("Telegram linking and commands", () => {
  it("asks unlinked chats to link from the site", async () => {
    const f = fakeTg();
    await tg.handleUpdate(msg(7001, "/ds"), deps(f.call));
    expect(f.texts()[0]).toContain("Kết nối Telegram");
  });

  it("links a chat with a one-time link, then accepts commands", async () => {
    const u = gUser("Linh");
    const nonce = users.createTelegramLink(u.id);
    const f = fakeTg();
    await tg.handleUpdate(msg(7002, `/start link_${nonce}`), deps(f.call));
    expect(f.texts()[0]).toContain("Đã kết nối");
    expect(users.getUserByTelegram(7002)?.id).toBe(u.id);
    expect(users.getUser(u.id)?.tg_username).toBe("u7002");

    await tg.handleUpdate(msg(7003, `/start link_${nonce}`), deps(f.call)); // used up
    expect(f.texts()[1]).toContain("hết hạn");
    expect(users.getUserByTelegram(7003)).toBeUndefined();

    await tg.handleUpdate(msg(7002, "/them fpt XXX vnm hpg mwg"), deps(f.call));
    expect(users.listWatch(u.id)).toEqual(["FPT", "VNM", "HPG"]);
    expect(f.texts()[2]).toMatch(/XXX: không tìm thấy/);
    expect(f.texts()[2]).toMatch(/MWG: đã đủ 3 mã/);
    await tg.handleUpdate(msg(7002, "/xoa VNM"), deps(f.call));
    expect(users.listWatch(u.id)).toEqual(["FPT", "HPG"]);
    await tg.handleUpdate(msg(7002, "/tat"), deps(f.call));
    expect(users.getUser(u.id)!.alert_tg).toBe(0);
    await tg.handleUpdate(msg(7002, "/bat"), deps(f.call));
    expect(users.getUser(u.id)!.alert_tg).toBe(1);
  });

  it("moves a Telegram account to the newest site account that links it", () => {
    const a = gUser(), b = gUser();
    users.linkTelegram(users.createTelegramLink(a.id), { id: 7100 });
    users.linkTelegram(users.createTelegramLink(b.id), { id: 7100 });
    expect(users.getUser(a.id)!.tg_id).toBeNull();
    expect(users.getUserByTelegram(7100)!.id).toBe(b.id);
  });
});

describe("alerts", () => {
  it("emails watchers and messages linked Telegram chats, once", async () => {
    const both = gUser("Both"), mailOnly = gUser("Mail"), muted = gUser("Muted"), other = gUser("Other");
    users.linkTelegram(users.createTelegramLink(both.id), { id: 8001 });
    users.addWatch(both, "ZZA"); users.addWatch(both, "ZZB");
    users.addWatch(mailOnly, "ZZA");
    users.addWatch(muted, "ZZA"); users.setChannel(muted.id, "email", false);
    users.addWatch(other, "ZZC");

    for (const c of ["ZZA", "ZZB", "ZZC"]) expect(users.recordChanges(row(c, "NEUTRAL"))).toBe(0); // first state
    expect(users.recordChanges(row("ZZA", "NEUTRAL"))).toBe(0); // unchanged
    expect(users.recordChanges(row("ZZA", "BUY_ZONE", "BUY"))).toBe(2);
    expect(users.recordChanges(row("ZZB", "NEAR_TOP"))).toBe(1);

    const mails: Mail[] = [];
    const tgs: { chat: number; html: string }[] = [];
    const s = { mail: async (m: Mail) => { mails.push(m); }, telegram: async (chat: number, html: string) => { tgs.push({ chat, html }); } };
    expect(await alerts.dispatchAlerts(s)).toBe(3);

    expect(mails.map((m) => m.to).sort()).toEqual([both.email, mailOnly.email].sort());
    const m = mails.find((x) => x.to === both.email)!;
    expect(m.subject).toContain("ZZA, ZZB");
    expect(m.html).toContain("Vùng mua");
    expect(m.text).toContain("Ngắn hạn: Theo dõi -> Mua");
    expect(mails.find((x) => x.to === mailOnly.email)!.text).not.toContain("ZZB");
    expect(tgs).toHaveLength(1);
    expect(tgs[0].chat).toBe(8001);
    expect(tgs[0].html).toContain("Trung tính → <b>Vùng mua</b>");

    expect(users.unsentEvents()).toEqual([]);
    expect(await alerts.dispatchAlerts(s)).toBe(0);
  });

  it("stops Telegram alerts for a chat that blocked the bot, keeps email", async () => {
    const u = gUser();
    users.linkTelegram(users.createTelegramLink(u.id), { id: 9001 });
    users.addWatch(u, "ZZD");
    users.recordChanges(row("ZZD", "NEUTRAL"));
    users.recordChanges(row("ZZD", "SELL_ZONE"));
    const blocked = tg.telegramSender(async () => { throw new tg.TelegramError(403, "blocked"); });
    const mails: Mail[] = [];
    expect(await alerts.dispatchAlerts({ mail: async (m) => { mails.push(m); }, telegram: blocked })).toBe(1);
    expect(users.getUser(u.id)!.alert_tg).toBe(0);
    expect(users.getUser(u.id)!.alert_email).toBe(1);
    expect(mails).toHaveLength(1);
  });
});

// Accounts, sign-in sessions, watchlists and the signal-change events that alerts are built from.
// Users sign in with Google. Alerts go by email, and to Telegram when the user links the bot.
import crypto from "node:crypto";
import { getDb, type ScoreRow } from "./cache";

export const FREE_WATCHLIST = 3;
export const SESSION_DAYS = 60;
const LINK_TTL_MS = 10 * 60_000;

export interface User {
  id: number;
  google_sub: string | null;
  email: string | null;
  name: string;
  /** linked Telegram chat (private chat id = Telegram user id) */
  tg_id: number | null;
  tg_username: string | null;
  plan: string;
  alert_email: number;
  alert_tg: number;
  created_at: number;
}

const USERS_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    google_sub TEXT UNIQUE,
    email TEXT,
    name TEXT NOT NULL,
    tg_id INTEGER UNIQUE,
    tg_username TEXT,
    plan TEXT NOT NULL DEFAULT 'free',
    alert_email INTEGER NOT NULL DEFAULT 1,
    alert_tg INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`;

let ready: unknown = null;
function db() {
  const d = getDb();
  if (ready === d) return d;
  // the first version identified users by Telegram only: move them to the Google-first table
  const cols = new Set((d.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name));
  if (cols.size && !cols.has("google_sub")) {
    d.exec(`
      BEGIN;
      ${USERS_SQL.replace("users", "users_v2")};
      INSERT INTO users_v2 (id, name, tg_id, tg_username, plan, alert_tg, created_at)
        SELECT id, name, tg_id, username, plan, alerts_on, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_v2 RENAME TO users;
      DROP TABLE IF EXISTS login_requests;
      COMMIT;
    `);
  }
  d.exec(`
    ${USERS_SQL};
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tg_links (
      nonce TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS watchlist (
      user_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, code)
    );
    CREATE INDEX IF NOT EXISTS watchlist_code ON watchlist(code);
    CREATE TABLE IF NOT EXISTS signal_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      kind TEXT NOT NULL,
      prev TEXT,
      next TEXT,
      close REAL,
      change_pct REAL,
      at INTEGER NOT NULL,
      sent INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS signal_events_code ON signal_events(code, at);
    -- last end-of-day state per stock that alerts compare against (only end-of-day data updates it,
    -- so intraday page views do not trigger alerts)
    CREATE TABLE IF NOT EXISTS alert_state (
      code TEXT PRIMARY KEY,
      zone TEXT,
      short_signal TEXT,
      long_signal TEXT
    );
  `);
  ready = d;
  return d;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// ---------- users ----------

/** Sign-in with Google: find the user by their Google id (or create one). */
export function upsertGoogleUser(g: { sub: string; email: string; name?: string }): User {
  const name = g.name?.trim() || g.email.split("@")[0];
  db().prepare(
    `INSERT INTO users (google_sub, email, name, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name`,
  ).run(g.sub, g.email, name, Date.now());
  return db().prepare("SELECT * FROM users WHERE google_sub = ?").get(g.sub) as unknown as User;
}

export const getUser = (id: number) => db().prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as User | undefined;
export const getUserByTelegram = (tgId: number) =>
  db().prepare("SELECT * FROM users WHERE tg_id = ?").get(tgId) as unknown as User | undefined;

export type Channel = "email" | "tg";
export function setChannel(userId: number, ch: Channel, on: boolean) {
  db().prepare(`UPDATE users SET ${ch === "email" ? "alert_email" : "alert_tg"} = ? WHERE id = ?`).run(on ? 1 : 0, userId);
}

/** Premium: plan set in the database, or an email listed in PREMIUM_EMAILS (comma separated; until payments exist). */
const premiumEmails = () => new Set((process.env.PREMIUM_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
export const isPremium = (u: User | undefined | null): boolean =>
  !!u && (u.plan === "premium" || (!!u.email && premiumEmails().has(u.email.toLowerCase())) || isAdmin(u));
export const watchLimit = (u: User) => (isPremium(u) ? Infinity : FREE_WATCHLIST);
/** Site owner: emails listed in ADMIN_EMAILS (comma separated). Admins are Premium too. */
const adminEmails = () => new Set((process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
export const isAdmin = (u: User | undefined | null) => !!u?.email && adminEmails().has(u.email.toLowerCase());

// ---------- sessions ----------

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString("base64url");
  db().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(sha(token), userId, Date.now() + SESSION_DAYS * 86400e3);
  return token;
}

export function getUserBySession(token: string | undefined | null): User | undefined {
  if (!token) return undefined;
  return db().prepare(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  ).get(sha(token), Date.now()) as unknown as User | undefined;
}

export function deleteSession(token: string) {
  db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
}

// ---------- linking Telegram ----------
// The signed-in user gets a one-time link t.me/<bot>?start=link_<nonce>; opening it in Telegram
// attaches that chat to their account.

export function createTelegramLink(userId: number): string {
  const nonce = crypto.randomBytes(18).toString("base64url");
  const now = Date.now();
  db().prepare("DELETE FROM tg_links WHERE created_at < ? OR user_id = ?").run(now - LINK_TTL_MS, userId);
  db().prepare("INSERT INTO tg_links (nonce, user_id, created_at) VALUES (?, ?, ?)").run(nonce, userId, now);
  return nonce;
}

/** Attach a Telegram chat to the account that created `nonce`. Returns that user, or undefined if the link is invalid. */
export function linkTelegram(nonce: string, tg: { id: number; username?: string }): User | undefined {
  const r = db().prepare("SELECT user_id, created_at FROM tg_links WHERE nonce = ?").get(nonce) as
    | { user_id: number; created_at: number } | undefined;
  if (!r || r.created_at < Date.now() - LINK_TTL_MS) return undefined;
  db().prepare("DELETE FROM tg_links WHERE nonce = ?").run(nonce);
  // one Telegram account belongs to one site account
  db().prepare("UPDATE users SET tg_id = NULL, tg_username = NULL WHERE tg_id = ? AND id <> ?").run(tg.id, r.user_id);
  db().prepare("UPDATE users SET tg_id = ?, tg_username = ?, alert_tg = 1 WHERE id = ?").run(tg.id, tg.username ?? null, r.user_id);
  return getUser(r.user_id);
}

export function unlinkTelegram(userId: number) {
  db().prepare("UPDATE users SET tg_id = NULL, tg_username = NULL WHERE id = ?").run(userId);
}

// ---------- watchlist ----------

export function listWatch(userId: number): string[] {
  return (db().prepare("SELECT code FROM watchlist WHERE user_id = ? ORDER BY created_at").all(userId) as { code: string }[])
    .map((r) => r.code);
}

export type AddResult = "added" | "exists" | "limit";

export function addWatch(u: User, code: string): AddResult {
  const list = listWatch(u.id);
  if (list.includes(code)) return "exists";
  if (list.length >= watchLimit(u)) return "limit";
  db().prepare("INSERT INTO watchlist (user_id, code, created_at) VALUES (?, ?, ?)").run(u.id, code, Date.now());
  return "added";
}

export function removeWatch(userId: number, code: string): boolean {
  return Number(db().prepare("DELETE FROM watchlist WHERE user_id = ? AND code = ?").run(userId, code).changes) > 0;
}

// ---------- signal-change events ----------

export type EventKind = "zone" | "short" | "long";
export interface SignalEvent {
  id: number; code: string; kind: EventKind; prev: string | null; next: string | null;
  close: number; change_pct: number; at: number; sent: number;
}

/** What changed between the previous score of a stock and the new one. A first score is not a change. */
export function diffScore(prev: Pick<ScoreRow, "zone" | "short_signal" | "long_signal"> | undefined, next: Pick<ScoreRow, "zone" | "short_signal" | "long_signal">) {
  const out: { kind: EventKind; prev: string; next: string }[] = [];
  if (!prev) return out;
  if (prev.zone != null && next.zone != null && prev.zone !== next.zone) out.push({ kind: "zone", prev: prev.zone, next: next.zone });
  if (prev.short_signal && next.short_signal && prev.short_signal !== next.short_signal)
    out.push({ kind: "short", prev: prev.short_signal, next: next.short_signal });
  if (prev.long_signal && next.long_signal && prev.long_signal !== next.long_signal)
    out.push({ kind: "long", prev: prev.long_signal, next: next.long_signal });
  return out;
}

/** Record what changed for one stock since the last end-of-day state, and remember the new state. */
export function recordChanges(next: ScoreRow) {
  const prev = db().prepare("SELECT zone, short_signal, long_signal FROM alert_state WHERE code = ?").get(next.code) as
    Pick<ScoreRow, "zone" | "short_signal" | "long_signal"> | undefined;
  const changes = diffScore(prev, next);
  db().prepare("INSERT OR REPLACE INTO alert_state (code, zone, short_signal, long_signal) VALUES (?,?,?,?)")
    .run(next.code, next.zone, next.short_signal, next.long_signal);
  const ins = db().prepare("INSERT INTO signal_events (code, kind, prev, next, close, change_pct, at) VALUES (?,?,?,?,?,?,?)");
  for (const c of changes) ins.run(next.code, c.kind, c.prev, c.next, next.close, next.change_pct, next.updated_at);
  return changes.length;
}

export function unsentEvents(): SignalEvent[] {
  return db().prepare("SELECT * FROM signal_events WHERE sent = 0 ORDER BY id").all() as unknown as SignalEvent[];
}

export function markSent(ids: number[]) {
  const st = db().prepare("UPDATE signal_events SET sent = 1 WHERE id = ?");
  for (const id of ids) st.run(id);
}

export function recentEvents(codes: string[], sinceMs: number): SignalEvent[] {
  if (!codes.length) return [];
  return db().prepare(
    `SELECT * FROM signal_events WHERE code IN (${codes.map(() => "?").join(",")}) AND at >= ? ORDER BY at DESC, id DESC LIMIT 50`,
  ).all(...codes, sinceMs) as unknown as SignalEvent[];
}

/** Users watching any of `codes` with at least one alert channel on, with the codes each watches. */
export function watchersOf(codes: string[]): { user: User; codes: string[] }[] {
  if (!codes.length) return [];
  const rows = db().prepare(
    `SELECT u.*, w.code AS wcode FROM watchlist w JOIN users u ON u.id = w.user_id
     WHERE ((u.alert_email = 1 AND u.email IS NOT NULL) OR (u.alert_tg = 1 AND u.tg_id IS NOT NULL))
       AND w.code IN (${codes.map(() => "?").join(",")})`,
  ).all(...codes) as unknown as (User & { wcode: string })[];
  const by = new Map<number, { user: User; codes: string[] }>();
  for (const r of rows) {
    const { wcode, ...u } = r;
    (by.get(u.id) ?? by.set(u.id, { user: u, codes: [] }).get(u.id)!).codes.push(wcode);
  }
  return [...by.values()];
}

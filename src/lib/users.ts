// Accounts, sign-in sessions, watchlists and the signal-change events that alerts are built from.
// Identity is a Telegram account: users sign in through the bot, which also delivers their alerts.
import crypto from "node:crypto";
import { getDb, type ScoreRow } from "./cache";

export const FREE_WATCHLIST = 3;
export const SESSION_DAYS = 60;
const LOGIN_TTL_MS = 10 * 60_000;

export interface User {
  id: number;
  tg_id: number;
  username: string | null;
  name: string;
  plan: string;
  alerts_on: number;
  created_at: number;
}

let ready = false;
function db() {
  const d = getDb();
  if (!ready) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tg_id INTEGER NOT NULL UNIQUE,
        username TEXT,
        name TEXT NOT NULL,
        plan TEXT NOT NULL DEFAULT 'free',
        alerts_on INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS login_requests (
        nonce TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        user_id INTEGER,
        consumed INTEGER NOT NULL DEFAULT 0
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
      -- last end-of-day state per stock that alerts compare against (only the market scan updates it,
      -- so intraday page views do not trigger alerts)
      CREATE TABLE IF NOT EXISTS alert_state (
        code TEXT PRIMARY KEY,
        zone TEXT,
        short_signal TEXT,
        long_signal TEXT
      );
    `);
    ready = true;
  }
  return d;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// ---------- users ----------

export function upsertTelegramUser(tg: { id: number; username?: string; first_name?: string; last_name?: string }): User {
  const name = [tg.first_name, tg.last_name].filter(Boolean).join(" ") || tg.username || `User ${tg.id}`;
  db().prepare(
    `INSERT INTO users (tg_id, username, name, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET username = excluded.username, name = excluded.name`,
  ).run(tg.id, tg.username ?? null, name, Date.now());
  return db().prepare("SELECT * FROM users WHERE tg_id = ?").get(tg.id) as unknown as User;
}

export const getUserByTelegram = (tgId: number) =>
  db().prepare("SELECT * FROM users WHERE tg_id = ?").get(tgId) as unknown as User | undefined;

export function setAlerts(userId: number, on: boolean) {
  db().prepare("UPDATE users SET alerts_on = ? WHERE id = ?").run(on ? 1 : 0, userId);
}

export const isPremium = (u: User) => u.plan === "premium";
export const watchLimit = (u: User) => (isPremium(u) ? Infinity : FREE_WATCHLIST);

// ---------- sign-in through the bot ----------
// The site creates a request (random nonce + a short code shown on the page). The user opens
// t.me/<bot>?start=login_<nonce>, checks that the bot shows the same code and confirms. The page polls
// with the nonce (bound to its browser by a cookie) and receives a session.

export function createLoginRequest(): { nonce: string; code: string } {
  const nonce = crypto.randomBytes(18).toString("base64url");
  const code = String(crypto.randomInt(1000, 10000));
  const now = Date.now();
  db().prepare("DELETE FROM login_requests WHERE created_at < ?").run(now - LOGIN_TTL_MS);
  db().prepare("INSERT INTO login_requests (nonce, code, created_at) VALUES (?, ?, ?)").run(nonce, code, now);
  return { nonce, code };
}

export function getLoginRequest(nonce: string) {
  const r = db().prepare("SELECT * FROM login_requests WHERE nonce = ?").get(nonce) as
    | { nonce: string; code: string; created_at: number; user_id: number | null; consumed: number }
    | undefined;
  return r && r.created_at >= Date.now() - LOGIN_TTL_MS ? r : undefined;
}

/** Called when the user confirms in Telegram. False if the request is unknown, expired or already used. */
export function confirmLogin(nonce: string, userId: number): boolean {
  const r = getLoginRequest(nonce);
  if (!r || r.consumed || r.user_id != null) return false;
  db().prepare("UPDATE login_requests SET user_id = ? WHERE nonce = ?").run(userId, nonce);
  return true;
}

/** Polled by the page: once confirmed, returns a new session token (only once). */
export function claimLogin(nonce: string): { status: "pending" | "expired" } | { status: "ok"; token: string } {
  const r = getLoginRequest(nonce);
  if (!r || r.consumed) return { status: "expired" };
  if (r.user_id == null) return { status: "pending" };
  db().prepare("UPDATE login_requests SET consumed = 1 WHERE nonce = ?").run(nonce);
  return { status: "ok", token: createSession(r.user_id) };
}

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

/** Record what changed for one stock since the last end-of-day scan, and remember the new state. */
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

/** Users with alerts on who watch any of `codes`, with the codes each watches. */
export function watchersOf(codes: string[]): { user: User; codes: string[] }[] {
  if (!codes.length) return [];
  const rows = db().prepare(
    `SELECT u.*, w.code AS wcode FROM watchlist w JOIN users u ON u.id = w.user_id
     WHERE u.alerts_on = 1 AND w.code IN (${codes.map(() => "?").join(",")})`,
  ).all(...codes) as unknown as (User & { wcode: string })[];
  const by = new Map<number, { user: User; codes: string[] }>();
  for (const r of rows) {
    const { wcode, ...u } = r;
    (by.get(u.id) ?? by.set(u.id, { user: u, codes: [] }).get(u.id)!).codes.push(wcode);
  }
  return [...by.values()];
}

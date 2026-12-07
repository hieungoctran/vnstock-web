// "Nhận định YouTuber" (Premium): new videos of selected Vietnamese finance channels, summarised into the market view
// and the stocks the speaker says to buy / sell, then graded against the price afterwards.
// Pipeline per video: channel feed → watch page (length, live state) → Gemini notes → Claude summary → calls.
import { getDb } from "../cache";
import { getBars, getStockList } from "../providers";
import type { Bar } from "../types";
import { getChannelVideos, getVideoInfo, resolveChannel } from "./feed";
import { geminiEnabled, videoNotes } from "./gemini";
import { claudeEnabled, cleanSummary, summarizeNotes, type Action, type VideoSummary } from "./summarize";

export type VideoStatus = "new" | "waiting_live" | "skipped" | "summarized" | "not_market" | "failed";

export interface Channel { channel_id: string; handle: string | null; title: string; enabled: number; added_at: number; checked_at: number | null }
export interface VideoRow {
  video_id: string; channel_id: string; title: string; published_at: number; length_sec: number | null; was_live: number;
  status: VideoStatus; attempts: number; error: string | null; notes: string | null; summary_json: string | null;
  notes_model: string | null; sum_model: string | null; in_tok: number; out_tok: number; gem_in_tok: number; gem_out_tok: number;
  summarized_at: number | null;
}
export interface CallRow {
  video_id: string; code: string; action: Action; channel_id: string; called_at: number;
  p0: number | null; x5: number | null; x20: number | null; x60: number | null; final: number;
}

type Seed = { channel_id: string; handle: string; title: string };
/** Channels added on first start (checked active in Dec 2026); edit the list on /quan-tri/kenh-youtube. */
const SEED: Seed[] = [
  { channel_id: "UCa5yDrc09_ijxpaFjxa0fPQ", handle: "@Mykytaichinh", title: "MỸ KỲ TÀI CHÍNH" },
  { channel_id: "UCeCUvXYMbKs0BjOIRaIdDjw", handle: "", title: "Ichimoku Trịnh Phát" },
  { channel_id: "UCvHc4F6unVDd2BjDHap7VTA", handle: "", title: "THAI NGO CAPITAL" },
  { channel_id: "UCe777sDMl0TpdDZAXntty8A", handle: "", title: "Ngọc Anh Chứng Khoán" },
  { channel_id: "UC7ynIgCzOnZWplqTFVozF8g", handle: "", title: "Chứng Khoán Ông Toàn Vlog" },
];
/** Later batches: each is added once (its own flag), so a database seeded earlier gets them too. */
const SEED_BATCHES: [string, Seed[]][] = [
  ["seeded", SEED],
  ["seeded_2026_12_07", [
    { channel_id: "UCrHgQJobLxQuJYN-OXKSGlw", handle: "@ichimokuclub", title: "Ichimoku Club" },
    { channel_id: "UC5Z-TgMfk2M7BA8InsqFtyA", handle: "@DứaIchimokuTakeProfit", title: "Dứa Ichimoku Take Profit" },
    { channel_id: "UCsUwDEa1bpTVpVzTU4Hjugw", handle: "@Anhbotoii", title: "Chứng Khoán Xào Bơ Tỏi" },
  ]],
];

const MIN_LENGTH_SEC = 180; // shorts and teasers carry no real analysis
const LOOKBACK_MS = 7 * 86400e3; // videos older than this when first seen are not summarised
const FIRST_PER_CHANNEL = 3; // a newly added channel: only its latest few videos
const FEED_EVERY_MS = 30 * 60_000;
const PER_TICK = 2;
const MAX_ATTEMPTS = 3;
const LIVE_SETTLE_MS = 20 * 60_000; // a stream that just ended: YouTube needs a while before the recording can be read
const RETRY_STEP_MS = 45 * 60_000; // after a failure wait 45 min, then 90 min
const LIVE_CHECKS_PER_TICK = 10;
export const dailyMax = () => Number(process.env.YT_DAILY_MAX) || 30;
export const GRADE_AFTER = [5, 20, 60] as const;

let ready: unknown = null;
function db() {
  const d = getDb();
  if (ready === d) return d;
  d.exec(`CREATE TABLE IF NOT EXISTS yt_channels (
      channel_id TEXT PRIMARY KEY, handle TEXT, title TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
      added_at INTEGER NOT NULL, checked_at INTEGER);
    CREATE TABLE IF NOT EXISTS yt_videos (
      video_id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, title TEXT NOT NULL, published_at INTEGER NOT NULL,
      length_sec INTEGER, was_live INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'new',
      attempts INTEGER NOT NULL DEFAULT 0, error TEXT, notes TEXT, summary_json TEXT, notes_model TEXT, sum_model TEXT,
      in_tok INTEGER NOT NULL DEFAULT 0, out_tok INTEGER NOT NULL DEFAULT 0, gem_in_tok INTEGER NOT NULL DEFAULT 0,
      gem_out_tok INTEGER NOT NULL DEFAULT 0, summarized_at INTEGER);
    CREATE INDEX IF NOT EXISTS yt_videos_pub ON yt_videos(published_at);
    CREATE INDEX IF NOT EXISTS yt_videos_status ON yt_videos(status);
    CREATE TABLE IF NOT EXISTS yt_calls (
      video_id TEXT NOT NULL, code TEXT NOT NULL, action TEXT NOT NULL, channel_id TEXT NOT NULL, called_at INTEGER NOT NULL,
      p0 REAL, x5 REAL, x20 REAL, x60 REAL, final INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (video_id, code));
    CREATE INDEX IF NOT EXISTS yt_calls_code ON yt_calls(code, called_at);
    CREATE TABLE IF NOT EXISTS yt_state (k TEXT PRIMARY KEY, v TEXT);`);
  try { d.exec("ALTER TABLE yt_videos ADD COLUMN retry_at INTEGER"); } catch { /* already there */ }
  // each batch seeds once: a channel removed later must not come back
  const ins = d.prepare("INSERT OR IGNORE INTO yt_channels (channel_id, handle, title, enabled, added_at) VALUES (?,?,?,1,?)");
  for (const [flag, list] of SEED_BATCHES) {
    if (d.prepare("SELECT 1 FROM yt_state WHERE k = ?").get(flag)) continue;
    for (const c of list) ins.run(c.channel_id, c.handle || null, c.title, Date.now());
    d.prepare("INSERT OR REPLACE INTO yt_state (k, v) VALUES (?, '1')").run(flag);
  }
  ready = d;
  return d;
}

// ---------------- channels ----------------
export const listChannels = () => db().prepare("SELECT * FROM yt_channels ORDER BY title").all() as unknown as Channel[];

export async function addChannel(input: string): Promise<Channel> {
  const c = await resolveChannel(input);
  db().prepare("INSERT OR IGNORE INTO yt_channels (channel_id, handle, title, enabled, added_at) VALUES (?,?,?,1,?)")
    .run(c.channelId, c.handle, c.title, Date.now());
  db().prepare("UPDATE yt_channels SET enabled = 1, title = ?, handle = COALESCE(?, handle) WHERE channel_id = ?").run(c.title, c.handle, c.channelId);
  return db().prepare("SELECT * FROM yt_channels WHERE channel_id = ?").get(c.channelId) as unknown as Channel;
}
export const setChannelEnabled = (id: string, on: boolean) => db().prepare("UPDATE yt_channels SET enabled = ? WHERE channel_id = ?").run(on ? 1 : 0, id);
/** Removes the channel; its summarised videos stay (they are part of the track record). */
export function removeChannel(id: string) {
  db().prepare("DELETE FROM yt_channels WHERE channel_id = ?").run(id);
  db().prepare("DELETE FROM yt_videos WHERE channel_id = ? AND status <> 'summarized'").run(id);
}

// ---------------- videos ----------------
export const parseSummary = (v: Pick<VideoRow, "summary_json">): VideoSummary | null => {
  try { return v.summary_json ? (JSON.parse(v.summary_json) as VideoSummary) : null; } catch { return null; }
};

export function listVideos(opts: { channel?: string; code?: string; limit?: number; since?: number } = {}): VideoRow[] {
  const where = ["v.status IN ('summarized','new','waiting_live','failed')"], args: (string | number)[] = [];
  if (opts.channel) { where.push("v.channel_id = ?"); args.push(opts.channel); }
  if (opts.since) { where.push("v.published_at >= ?"); args.push(opts.since); }
  if (opts.code) { where.push("v.video_id IN (SELECT video_id FROM yt_calls WHERE code = ?)"); args.push(opts.code); }
  return db().prepare(`SELECT v.* FROM yt_videos v WHERE ${where.join(" AND ")} ORDER BY v.published_at DESC LIMIT ?`)
    .all(...args, opts.limit ?? 60) as unknown as VideoRow[];
}

/** every video, any status (admin page) */
export const adminVideos = (limit = 60) =>
  db().prepare("SELECT * FROM yt_videos ORDER BY published_at DESC LIMIT ?").all(limit) as unknown as VideoRow[];

/** Summarise this video again from its stored notes (or from scratch when there are none). */
export function resummarize(videoId: string, fresh = false) {
  db().prepare(`UPDATE yt_videos SET status = 'new', attempts = 0, error = NULL, retry_at = NULL${fresh ? ", notes = NULL" : ""} WHERE video_id = ?`).run(videoId);
}

export interface Usage { videos: number; claudeIn: number; claudeOut: number; geminiIn: number; geminiOut: number }
export function usageSince(t: number): Usage {
  const r = db().prepare(`SELECT COUNT(*) n, SUM(in_tok) ci, SUM(out_tok) co, SUM(gem_in_tok) gi, SUM(gem_out_tok) go
    FROM yt_videos WHERE summarized_at >= ?`).get(t) as { n: number; ci: number | null; co: number | null; gi: number | null; go: number | null };
  return { videos: r.n, claudeIn: r.ci ?? 0, claudeOut: r.co ?? 0, geminiIn: r.gi ?? 0, geminiOut: r.go ?? 0 };
}

// ---------------- pipeline ----------------
async function pollFeeds(log: (s: string) => void) {
  const now = Date.now();
  for (const ch of listChannels().filter((c) => c.enabled && (c.checked_at ?? 0) < now - FEED_EVERY_MS)) {
    try {
      const first = ch.checked_at == null;
      const vids = (await getChannelVideos(ch.channel_id)).filter((v) => v.published >= now - LOOKBACK_MS);
      const ins = db().prepare("INSERT OR IGNORE INTO yt_videos (video_id, channel_id, title, published_at) VALUES (?,?,?,?)");
      let added = 0;
      for (const v of first ? vids.slice(0, FIRST_PER_CHANNEL) : vids) added += Number(ins.run(v.videoId, ch.channel_id, v.title, v.published).changes);
      // titles change (a live stream renamed after it ends)
      const upd = db().prepare("UPDATE yt_videos SET title = ? WHERE video_id = ?");
      for (const v of vids) upd.run(v.title, v.videoId);
      db().prepare("UPDATE yt_channels SET checked_at = ? WHERE channel_id = ?").run(now, ch.channel_id);
      if (added) log(`${ch.title}: ${added} video mới`);
    } catch (e) {
      log(`${ch.title}: lỗi đọc feed: ${(e as Error).message}`);
    }
  }
}

async function processVideo(v: VideoRow, codes: Set<string>, channelTitle: string, log: (s: string) => void) {
  const set = (cols: Record<string, string | number | null>) => {
    const keys = Object.keys(cols);
    db().prepare(`UPDATE yt_videos SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE video_id = ?`).run(...keys.map((k) => cols[k]), v.video_id);
  };
  try {
    if (!v.notes) {
      const info = await getVideoInfo(v.video_id);
      if (info) {
        set({ length_sec: info.lengthSec, was_live: Number(info.wasLive) });
        if (info.liveNow) return set({ status: "waiting_live" }); // summarised once the stream has ended
        if (!info.playable) return set({ status: "skipped", error: "video không xem được công khai" });
        if (info.lengthSec > 0 && info.lengthSec < MIN_LENGTH_SEC) return set({ status: "skipped", error: "video ngắn" });
      }
      const n = await videoNotes(v.video_id);
      set({ notes: n.text, notes_model: n.model, gem_in_tok: n.inputTokens, gem_out_tok: n.outputTokens });
      v = { ...v, notes: n.text };
    }
    const r = await summarizeNotes({ title: v.title, channel: channelTitle, notes: v.notes! });
    const s = cleanSummary(r.summary, codes);
    set({
      status: s.about_market ? "summarized" : "not_market", summary_json: JSON.stringify(s), sum_model: r.model,
      in_tok: r.inputTokens, out_tok: r.outputTokens, summarized_at: Date.now(), error: null,
    });
    db().prepare("DELETE FROM yt_calls WHERE video_id = ?").run(v.video_id);
    const ins = db().prepare("INSERT OR REPLACE INTO yt_calls (video_id, code, action, channel_id, called_at) VALUES (?,?,?,?,?)");
    for (const c of s.stocks) ins.run(v.video_id, c.code, c.action, v.channel_id, v.published_at);
    log(`${channelTitle} · ${v.title}: ${s.stocks.length} mã (${r.inputTokens}+${r.outputTokens} token Claude)`);
  } catch (e) {
    const attempts = v.attempts + 1;
    set({ attempts, error: (e as Error).message.slice(0, 500), status: attempts >= MAX_ATTEMPTS ? "failed" : "new", retry_at: Date.now() + attempts * RETRY_STEP_MS });
    log(`${v.video_id}: lỗi (${attempts}/${MAX_ATTEMPTS}): ${(e as Error).message}`);
  }
}

/**
 * Streams that were live or scheduled: a cheap page check each tick, apart from the summary queue, so upcoming
 * streams never take the places of videos that are ready. An ended stream joins the queue after a short wait.
 */
async function refreshLive(log: (s: string) => void) {
  const rows = db().prepare("SELECT * FROM yt_videos WHERE status = 'waiting_live' ORDER BY published_at DESC LIMIT ?").all(LIVE_CHECKS_PER_TICK) as unknown as VideoRow[];
  for (const v of rows) {
    const info = await getVideoInfo(v.video_id).catch(() => null);
    if (!info || info.liveNow) continue;
    db().prepare("UPDATE yt_videos SET status = 'new', length_sec = ?, was_live = ?, retry_at = ? WHERE video_id = ?")
      .run(info.lengthSec, Number(info.wasLive), Date.now() + LIVE_SETTLE_MS, v.video_id);
    log(`${v.title}: live đã kết thúc, sẽ tóm tắt`);
  }
}

const g = globalThis as unknown as { __ytRunning?: boolean };
export const ytEnabled = () => geminiEnabled() && claudeEnabled();

/** One scheduler step: read the channel feeds, summarise a couple of pending videos, grade old calls. */
export async function ytTick(log: (s: string) => void = () => {}): Promise<void> {
  if (g.__ytRunning) return;
  g.__ytRunning = true;
  try {
    await pollFeeds(log);
    if (ytEnabled()) {
      await refreshLive(log);
      const doneToday = usageSince(Date.now() - 86400e3).videos;
      const room = Math.min(PER_TICK, dailyMax() - doneToday);
      if (room > 0) {
        const pending = db().prepare(`SELECT * FROM yt_videos WHERE status = 'new' AND attempts < ? AND COALESCE(retry_at, 0) <= ?
          ORDER BY published_at DESC LIMIT ?`).all(MAX_ATTEMPTS, Date.now(), room) as unknown as VideoRow[];
        if (pending.length) {
          const codes = new Set((await getStockList()).map((s) => s.code));
          const titles = new Map(listChannels().map((c) => [c.channel_id, c.title]));
          for (const v of pending) await processVideo(v, codes, titles.get(v.channel_id) ?? v.channel_id, log);
        }
      }
    }
    await gradeCalls(log);
  } finally {
    g.__ytRunning = false;
  }
}

// ---------------- grading ----------------
/** index of the last bar on or before t (ms), -1 if none */
const barAt = (bars: Bar[], tMs: number) => { let k = -1; for (let i = 0; i < bars.length && bars[i].time * 1000 <= tMs; i++) k = i; return k; };

/**
 * Return of the stock minus VN-Index after n sessions, from the last close on or before the video (the price a viewer
 * could act on). null until n sessions exist.
 */
export function gradeCall(bars: Bar[], idx: Bar[], calledAt: number): { p0: number | null; x: Record<number, number | null>; final: boolean } {
  const i0 = barAt(bars, calledAt), j0 = barAt(idx, calledAt);
  const x: Record<number, number | null> = {};
  for (const n of GRADE_AFTER) {
    const i = i0 + n;
    if (i0 < 0 || j0 < 0 || i >= bars.length) { x[n] = null; continue; }
    const j = barAt(idx, bars[i].time * 1000);
    x[n] = bars[i].close / bars[i0].close - 1 - (j >= 0 ? idx[j].close / idx[j0].close - 1 : 0);
  }
  return { p0: i0 >= 0 ? bars[i0].close : null, x, final: x[GRADE_AFTER[GRADE_AFTER.length - 1]] != null };
}

/** right / wrong for a buy or sell call, null for hold / watch or not graded yet */
export const callVerdict = (action: Action, x: number | null) => (x == null || (action !== "BUY" && action !== "SELL") ? null : (action === "BUY" ? x > 0 : x < 0));

let lastGrade = 0;
async function gradeCalls(log: (s: string) => void) {
  if (Date.now() - lastGrade < 6 * 3600e3) return;
  lastGrade = Date.now();
  const open = db().prepare("SELECT * FROM yt_calls WHERE final = 0 AND called_at < ?").all(Date.now() - 86400e3) as unknown as CallRow[];
  if (!open.length) return;
  const idx = await getBars("VNINDEX", 1).catch(() => [] as Bar[]);
  if (!idx.length) return;
  const upd = db().prepare("UPDATE yt_calls SET p0 = ?, x5 = ?, x20 = ?, x60 = ?, final = ? WHERE video_id = ? AND code = ?");
  let n = 0;
  for (const code of new Set(open.map((c) => c.code))) {
    const bars = await getBars(code, 1).catch(() => [] as Bar[]);
    if (!bars.length) continue;
    for (const c of open.filter((o) => o.code === code)) {
      const gr = gradeCall(bars, idx, c.called_at);
      upd.run(gr.p0, gr.x[5], gr.x[20], gr.x[60], Number(gr.final), c.video_id, c.code);
      n++;
    }
  }
  if (n) log(`chấm lại ${n} nhận định`);
}

export const callsFor = (videoIds: string[]) =>
  videoIds.length ? (db().prepare(`SELECT * FROM yt_calls WHERE video_id IN (${videoIds.map(() => "?").join(",")})`).all(...videoIds) as unknown as CallRow[]) : [];

export interface ChannelRecord { channel_id: string; videos: number; graded: number; right: number; avgX: number | null }
/** Buy / sell calls graded after 20 sessions, per channel. */
export function channelRecords(): ChannelRecord[] {
  const rows = db().prepare("SELECT * FROM yt_calls").all() as unknown as CallRow[];
  const vids = db().prepare("SELECT channel_id, COUNT(*) n FROM yt_videos WHERE status = 'summarized' GROUP BY channel_id").all() as { channel_id: string; n: number }[];
  return vids.map(({ channel_id, n }) => {
    const graded = rows.filter((r) => r.channel_id === channel_id && callVerdict(r.action, r.x20) != null);
    const signed = graded.map((r) => (r.action === "BUY" ? r.x20! : -r.x20!));
    return {
      channel_id, videos: n, graded: graded.length, right: graded.filter((r) => callVerdict(r.action, r.x20)).length,
      avgX: signed.length ? signed.reduce((a, b) => a + b, 0) / signed.length : null,
    };
  });
}

// YouTube channels: the public Atom feed of each channel (latest ~15 uploads, no API key) and the public watch page
// for a video's length and live state. Nothing here downloads media or captions.
import { decodeEntities } from "../news";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export interface FeedVideo {
  videoId: string;
  channelId: string;
  title: string;
  /** epoch ms */
  published: number;
  description: string;
}

const tag = (s: string, name: string) => s.match(new RegExp(`<${name}[^>]*>([^]*?)</${name}>`))?.[1] ?? "";

/** Videos in a channel's Atom feed, newest first. */
export function parseChannelFeed(xml: string): FeedVideo[] {
  const out: FeedVideo[] = [];
  for (const m of xml.matchAll(/<entry>([^]*?)<\/entry>/g)) {
    const e = m[1];
    const videoId = tag(e, "yt:videoId").trim();
    const published = Date.parse(tag(e, "published").trim());
    if (!/^[\w-]{11}$/.test(videoId) || !Number.isFinite(published)) continue;
    out.push({
      videoId, channelId: tag(e, "yt:channelId").trim(), title: decodeEntities(tag(e, "title").trim()), published,
      description: decodeEntities(tag(e, "media:description").trim()),
    });
  }
  return out.sort((a, b) => b.published - a.published);
}

async function get(url: string, accept = "text/html"): Promise<string> {
  const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "vi,en;q=0.8", accept }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

export const channelFeedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
export const getChannelVideos = async (channelId: string) => parseChannelFeed(await get(channelFeedUrl(channelId), "application/atom+xml"));

/** "UC…", a channel URL, "@handle" or a handle URL → channel id, title and handle (reads the public channel page). */
export async function resolveChannel(input: string): Promise<{ channelId: string; title: string; handle: string | null }> {
  const s = input.trim();
  const direct = s.match(/(?:^|\/channel\/)(UC[\w-]{22})(?:$|[/?#])/)?.[1];
  const handle = s.match(/(?:^|youtube\.com\/)(@[\w.\-%]+)/)?.[1] ?? null;
  if (!direct && !handle) throw new Error("Không nhận ra kênh: dán link kênh (youtube.com/@ten-kenh) hoặc mã UC…");
  const html = await get(direct ? `https://www.youtube.com/channel/${direct}` : `https://www.youtube.com/${handle}`);
  const channelId = direct ?? html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ?? html.match(/<meta itemprop="identifier" content="(UC[\w-]{22})"/)?.[1];
  if (!channelId) throw new Error("Không tìm thấy kênh này trên YouTube");
  const title = decodeEntities(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? "") || channelId;
  const h = handle ?? html.match(/"canonicalBaseUrl":"\/(@[^"]+)"/)?.[1] ?? null;
  return { channelId, title, handle: h ? decodeURIComponent(h) : null };
}

export interface VideoInfo {
  lengthSec: number;
  /** a live stream that has not ended yet (or not started): wait */
  liveNow: boolean;
  /** was streamed live */
  wasLive: boolean;
  playable: boolean;
}

/** Length and live state from the public watch page. */
export function parseWatchPage(html: string): VideoInfo | null {
  const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});(?:var |<\/script>)/s);
  if (!m) return null;
  let pr: { videoDetails?: { lengthSeconds?: string; isLive?: boolean; isUpcoming?: boolean; isLiveContent?: boolean }; playabilityStatus?: { status?: string } };
  try { pr = JSON.parse(m[1]); } catch { return null; }
  const d = pr.videoDetails ?? {};
  return {
    lengthSec: Number(d.lengthSeconds ?? 0),
    liveNow: !!(d.isLive || d.isUpcoming),
    wasLive: !!d.isLiveContent,
    playable: pr.playabilityStatus?.status === "OK",
  };
}

export async function getVideoInfo(videoId: string): Promise<VideoInfo | null> {
  return parseWatchPage(await get(`https://www.youtube.com/watch?v=${videoId}&hl=vi`));
}

export const videoUrl = (id: string, atSec?: number) => `https://www.youtube.com/watch?v=${id}${atSec ? `&t=${Math.max(0, Math.floor(atSec))}s` : ""}`;
export const thumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

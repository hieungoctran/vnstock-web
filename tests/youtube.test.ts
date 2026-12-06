import { describe, expect, it } from "vitest";
import { parseChannelFeed, parseWatchPage, videoUrl } from "../src/lib/youtube/feed";
import { cleanSummary, type VideoSummary } from "../src/lib/youtube/summarize";
import { callVerdict, gradeCall } from "../src/lib/youtube";
import type { Bar } from "../src/lib/types";

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>MỸ KỲ TÀI CHÍNH</title>
 <entry>
  <id>yt:video:paKHDHQyBIY</id><yt:videoId>paKHDHQyBIY</yt:videoId><yt:channelId>UCa5yDrc09_ijxpaFjxa0fPQ</yt:channelId>
  <title>Cổ phiếu FPT - Vì sao giá giảm? Có còn tiềm năng?</title>
  <published>2026-11-26T12:00:00+00:00</published>
  <media:group><media:title>x</media:title><media:description>Phân tích FPT &amp; ngành công nghệ</media:description></media:group>
 </entry>
 <entry>
  <id>yt:video:tN2CDJaj8ac</id><yt:videoId>tN2CDJaj8ac</yt:videoId><yt:channelId>UCa5yDrc09_ijxpaFjxa0fPQ</yt:channelId>
  <title>Cổ phiếu GEX - Phân tích tiềm năng tăng trưởng 2027</title>
  <published>2026-12-03T12:00:00+00:00</published>
 </entry>
</feed>`;

describe("youtube feed", () => {
  it("reads the channel feed, newest first", () => {
    const v = parseChannelFeed(FEED);
    expect(v.map((x) => x.videoId)).toEqual(["tN2CDJaj8ac", "paKHDHQyBIY"]);
    expect(v[1].description).toBe("Phân tích FPT & ngành công nghệ");
    expect(v[0].channelId).toBe("UCa5yDrc09_ijxpaFjxa0fPQ");
    expect(new Date(v[0].published).toISOString()).toBe("2026-12-03T12:00:00.000Z");
  });
  it("reads length and live state from the watch page", () => {
    const page = (d: object) => `<script>var ytInitialPlayerResponse = ${JSON.stringify({ videoDetails: d, playabilityStatus: { status: "OK" } })};var meta = 1;</script>`;
    expect(parseWatchPage(page({ lengthSeconds: "1052", isLiveContent: false }))).toEqual({ lengthSec: 1052, liveNow: false, wasLive: false, playable: true });
    expect(parseWatchPage(page({ lengthSeconds: "0", isLive: true, isLiveContent: true }))?.liveNow).toBe(true);
    expect(parseWatchPage("<html></html>")).toBeNull();
    expect(videoUrl("abc", 75.6)).toBe("https://www.youtube.com/watch?v=abc&t=75s");
  });
});

describe("summary cleanup", () => {
  const codes = new Set(["FPT", "VNM", "HPG"]);
  const s: VideoSummary = {
    about_market: true,
    market: { direction: "up", text: " VN-Index hướng 1.700 " },
    summary: ["ý 1", " ", "ý 2"],
    stocks: [
      { code: "fpt", action: "BUY", reason: "định giá rẻ", price_note: "", at_sec: 75.4 },
      { code: "CEO", action: "BUY", reason: "nghe nhầm", price_note: "", at_sec: 10 },
      { code: "VNM", action: "SELL", reason: "yếu", price_note: "cắt lỗ 60", at_sec: -3 },
      { code: "FPT", action: "SELL", reason: "trùng", price_note: "", at_sec: 900 },
      { code: "XYZ", action: "BUY", reason: "không có", price_note: "", at_sec: 1 },
    ],
  };
  it("keeps listed codes only, once each", () => {
    const c = cleanSummary(s, codes);
    expect(c.stocks.map((x) => `${x.code}:${x.action}:${x.at_sec}`)).toEqual(["FPT:BUY:75", "VNM:SELL:0"]);
    expect(c.summary).toEqual(["ý 1", "ý 2"]);
    expect(c.market.text).toBe("VN-Index hướng 1.700");
  });
  it("drops calls of videos not about the market", () => {
    expect(cleanSummary({ ...s, about_market: false }, codes).stocks).toEqual([]);
  });
});

describe("call grading", () => {
  const DAY = 86400, t0 = Date.parse("2026-06-01T08:00:00Z") / 1000;
  const mk = (f: (i: number) => number): Bar[] => Array.from({ length: 80 }, (_, i) => ({ time: t0 + i * DAY, open: f(i), high: f(i), low: f(i), close: f(i), volume: 1 }));
  const stock = mk((i) => 100 * (1 + 0.002 * i)); // +0.2%/session
  const idx = mk(() => 1500); // flat index
  it("stock minus VN-Index after 5 / 20 / 60 sessions from the last close before the video", () => {
    const calledAt = (t0 + 10 * DAY + 3600 * 5) * 1000; // evening of session 10
    const g = gradeCall(stock, idx, calledAt);
    expect(g.p0).toBeCloseTo(102, 6);
    expect(g.x[20]!).toBeCloseTo(stock[30].close / stock[10].close - 1, 6);
    expect(g.x[60]).not.toBeNull(); // session 70 exists: final
    expect(g.final).toBe(true);
    const late = gradeCall(stock, idx, (t0 + 50 * DAY + 3600 * 5) * 1000); // session 110 does not exist yet
    expect(late.x[20]).not.toBeNull();
    expect(late.x[60]).toBeNull();
    expect(late.final).toBe(false);
    expect(callVerdict("BUY", g.x[20])).toBe(true);
    expect(callVerdict("SELL", g.x[20])).toBe(false);
    expect(callVerdict("WATCH", g.x[20])).toBeNull();
  });
});

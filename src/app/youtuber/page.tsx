// "Nhận định YouTuber": the latest videos of followed Vietnamese finance channels. Summaries and calls are Premium.
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/ui";
import { ActionTag, VideoCard, YtLocked } from "@/components/YtVideos";
import { currentUser } from "@/lib/auth";
import { listScores } from "@/lib/cache";
import { pf } from "@/lib/format";
import { isAdmin, isPremium } from "@/lib/users";
import { callsFor, channelRecords, listChannels, listVideos, parseSummary } from "@/lib/youtube";
import type { Action } from "@/lib/youtube/summarize";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nhận định YouTuber chứng khoán", alternates: { canonical: "/youtuber" }, description: "Tóm tắt nhận định cổ phiếu nên mua, nên bán từ video và livestream của các YouTuber chứng khoán Việt Nam, kèm tỷ lệ nhận định đúng của từng kênh." };

export default async function YoutuberPage({ searchParams }: { searchParams: Promise<{ kenh?: string; ma?: string }> }) {
  const { kenh, ma } = await searchParams;
  const user = await currentUser();
  const premium = isPremium(user);
  const channels = listChannels();
  const names = new Map(channels.map((c) => [c.channel_id, c.title]));
  const channel = kenh && names.has(kenh) ? kenh : undefined;
  const code = ma && /^[A-Z0-9]{3}$/i.test(ma) ? ma.toUpperCase() : undefined;
  // the code filter reveals which videos talk about a stock: Premium only
  const videos = listVideos({ channel, code: premium ? code : undefined, limit: 40 });
  const calls = callsFor(videos.map((v) => v.video_id));
  const zones = new Map(listScores().map((s) => [s.code, s.zone]));
  const records = premium ? channelRecords() : [];

  // most mentioned stocks of the last 7 days (Premium)
  const week = Date.now() - 7 * 86400e3;
  const tally = new Map<string, Record<Action, number>>();
  for (const v of premium ? listVideos({ since: week, limit: 200 }) : []) {
    for (const s of parseSummary(v)?.stocks ?? []) {
      const t = tally.get(s.code) ?? { BUY: 0, SELL: 0, HOLD: 0, WATCH: 0 };
      t[s.action]++;
      tally.set(s.code, t);
    }
  }
  const hot = [...tally].map(([c, t]) => ({ c, t, n: t.BUY + t.SELL + t.HOLD + t.WATCH })).sort((a, b) => b.n - a.n || b.t.BUY - a.t.BUY).slice(0, 12);
  const href = (p: { kenh?: string; ma?: string }) => { const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString(); return `/youtuber${q ? `?${q}` : ""}`; };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Nhận định YouTuber chứng khoán</h1>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-mute">
            Video và livestream mới của các kênh phân tích chứng khoán Việt Nam được AI xem và tóm tắt: nhận định thị trường, mã được khuyên mua/bán kèm lý do và mốc thời gian.
            Đây là ý kiến của người làm video, không phải khuyến nghị của Chungkhoan247; AI có thể nghe nhầm, hãy bấm mốc thời gian để nghe lại đoạn gốc.
          </p>
        </div>
        {isAdmin(user) && <Link href="/quan-tri/kenh-youtube" className="text-xs text-accent hover:underline">Quản trị kênh →</Link>}
      </div>

      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-wrap" role="group" aria-label="Lọc kênh">
        <Link href={href({ ma: code })} className={`shrink-0 rounded-lg border px-3 py-1 text-xs ${!channel ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>Tất cả kênh</Link>
        {channels.filter((c) => c.enabled).map((c) => (
          <Link key={c.channel_id} href={href({ kenh: c.channel_id, ma: code })} className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1 text-xs ${channel === c.channel_id ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>{c.title}</Link>
        ))}
        {code && premium && <Link href={href({ kenh: channel })} className="shrink-0 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1 text-xs text-accent">Mã {code} ✕</Link>}
      </div>

      {!premium && <YtLocked user={!!user} next="/youtuber" />}

      {premium && hot.length > 0 && !code && (
        <Panel title="Mã được nhắc nhiều nhất 7 ngày qua">
          <div className="flex flex-wrap gap-2">
            {hot.map(({ c, t, n }) => (
              <Link key={c} href={href({ kenh: channel, ma: c })} className="rounded-lg border border-line px-2.5 py-1.5 text-sm hover:border-accent/40">
                <span className="font-semibold">{c}</span> <span className="text-xs text-mute">{n} video</span>
                <span className="ml-1.5 inline-flex gap-1">{(["BUY", "SELL", "HOLD", "WATCH"] as Action[]).filter((a) => t[a]).map((a) => <span key={a} className="text-[11px]"><ActionTag a={a} />{t[a] > 1 ? `×${t[a]}` : ""}</span>)}</span>
              </Link>
            ))}
          </div>
        </Panel>
      )}

      <div className="space-y-3">
        {videos.length === 0 && <Panel><p className="text-sm text-mute">{code ? `Chưa có video nào nhận định mã ${code}.` : "Chưa có video nào. Hệ thống đọc kênh mỗi 30 phút."}</p></Panel>}
        {videos.map((v) => (
          <VideoCard key={v.video_id} v={v} channel={names.get(v.channel_id) ?? ""} calls={calls.filter((c) => c.video_id === v.video_id)} premium={premium} zones={zones} highlight={code} />
        ))}
      </div>

      {premium && records.length > 0 && (
        <Panel title="Tỷ lệ đúng theo kênh">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] text-mute"><tr className="border-b border-line"><th className="py-1 font-normal">Kênh</th><th className="text-right font-normal">Video</th><th className="text-right font-normal">Khuyến nghị đã chấm</th><th className="text-right font-normal">Đúng</th><th className="text-right font-normal" title="Lãi trung bình nếu làm theo, so với VN-Index, sau 20 phiên">LN TB vs VNI</th></tr></thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.channel_id} className="border-b border-line/50 last:border-0">
                  <td className="py-1.5">{names.get(r.channel_id) ?? r.channel_id}</td>
                  <td className="num text-right">{r.videos}</td>
                  <td className="num text-right">{r.graded}</td>
                  <td className="num text-right">{r.graded ? `${Math.round((100 * r.right) / r.graded)}%` : "–"}</td>
                  <td className={`num text-right ${r.avgX == null ? "" : r.avgX >= 0 ? "text-up" : "text-down"}`}>{r.avgX == null ? "–" : pf(r.avgX, 1, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-mute">Chỉ chấm khuyến nghị Mua/Bán: mua đúng khi mã tăng hơn VN-Index sau 20 phiên kể từ giá đóng cửa trước video, bán đúng khi mã kém hơn. Cần vài tuần để có đủ dữ liệu.</p>
        </Panel>
      )}
    </div>
  );
}

// Admin: the YouTube channels followed by "Nhận định YouTuber", the latest videos and their processing state, token use.
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/ui";
import { AddChannel, ChannelButtons, RunNow, VideoButtons } from "@/components/YtAdmin";
import { currentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/users";
import { adminVideos, dailyMax, listChannels, usageSince, ytEnabled, type VideoStatus } from "@/lib/youtube";
import { videoUrl } from "@/lib/youtube/feed";
import { geminiEnabled, geminiModel } from "@/lib/youtube/gemini";
import { claudeEnabled, CLAUDE_MODEL } from "@/lib/youtube/summarize";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quản trị · Kênh YouTube — Chungkhoan247", robots: { index: false } };

const STATUS: Record<VideoStatus, string> = {
  new: "Chờ xử lý", waiting_live: "Đang live, chờ kết thúc", skipped: "Bỏ qua", summarized: "Đã tóm tắt",
  not_market: "Không về chứng khoán", failed: "Lỗi",
};
const vnTime = (t: number | null) => (t ? new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "—");
const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export default async function YoutubeAdmin() {
  const user = await currentUser();
  if (!isAdmin(user)) {
    return (
      <Panel title="Quản trị kênh YouTube">
        <p className="text-sm text-mute">{user ? "Tài khoản này không có quyền quản trị (thêm email vào ADMIN_EMAILS trên máy chủ)." : <>Cần <Link href="/dang-nhap?next=/quan-tri/kenh-youtube" className="text-accent hover:underline">đăng nhập</Link> bằng tài khoản quản trị.</>}</p>
      </Panel>
    );
  }
  const channels = listChannels();
  const videos = adminVideos(80);
  const titles = new Map(channels.map((c) => [c.channel_id, c.title]));
  const now = new Date();
  const month = usageSince(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const day = usageSince(Date.now() - 86400e3);
  const claudeUsd = (month.claudeIn * 0.1 + month.claudeOut * 0.5) / 1e6;

  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs text-mute"><Link href="/youtuber" className="text-accent hover:underline">Nhận định YouTuber</Link> / Quản trị</div>
        <h1 className="mt-1 text-2xl font-bold">Kênh YouTube theo dõi</h1>
      </div>

      {!ytEnabled() && (
        <div className="rounded-lg border border-ref/40 bg-ref/5 p-3 text-sm">
          Chưa tóm tắt được video: cần cấu hình trên máy chủ
          {!geminiEnabled() && <> <b>GEMINI_API_KEY</b> (Google AI Studio, để xem video)</>}
          {!geminiEnabled() && !claudeEnabled() && " và"}
          {!claudeEnabled() && <> <b>ANTHROPIC_API_KEY</b> (để tóm tắt)</>}. Video mới vẫn được ghi nhận và sẽ được tóm tắt khi có key.
        </div>
      )}

      <Panel title={`Kênh (${channels.length})`} right={<RunNow />}>
        <AddChannel />
        <ul className="mt-3 divide-y divide-line/60">
          {channels.map((c) => (
            <li key={c.channel_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <a href={`https://www.youtube.com/channel/${c.channel_id}`} target="_blank" rel="noopener noreferrer" className={`font-semibold hover:text-accent ${c.enabled ? "" : "text-mute line-through"}`}>{c.title}</a>
              {c.handle && <span className="text-xs text-mute">{c.handle}</span>}
              <span className="text-[11px] text-mute">đọc feed lần cuối: {vnTime(c.checked_at)}</span>
              <span className="ml-auto"><ChannelButtons id={c.channel_id} enabled={!!c.enabled} /></span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Chi phí">
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div><div className="text-xs text-mute">Video tóm tắt 24 giờ qua</div><div className="num text-lg font-semibold">{day.videos} / {dailyMax()}</div></div>
          <div><div className="text-xs text-mute">Tháng này · Claude ({CLAUDE_MODEL})</div><div className="num text-lg font-semibold">{month.videos} video · ~${claudeUsd.toFixed(2)}</div><div className="text-[11px] text-mute">{k(month.claudeIn)} token vào · {k(month.claudeOut)} ra</div></div>
          <div><div className="text-xs text-mute">Tháng này · Gemini ({geminiModel()})</div><div className="num text-lg font-semibold">{k(month.geminiIn)} token vào</div><div className="text-[11px] text-mute">{k(month.geminiOut)} ra · giá xem bảng giá Google AI</div></div>
        </div>
      </Panel>

      <Panel title="Video gần đây">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-[11px] text-mute"><tr className="border-b border-line"><th className="py-1.5 font-normal">Đăng</th><th className="font-normal">Kênh</th><th className="font-normal">Video</th><th className="font-normal">Trạng thái</th><th className="font-normal"></th></tr></thead>
            <tbody>
              {videos.map((v) => (
                <tr key={v.video_id} className="border-b border-line/50 align-top">
                  <td className="num whitespace-nowrap py-1.5 pr-2 text-xs text-mute">{vnTime(v.published_at)}</td>
                  <td className="max-w-40 truncate pr-2 text-xs">{titles.get(v.channel_id) ?? v.channel_id}</td>
                  <td className="max-w-80 pr-2"><a href={videoUrl(v.video_id)} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{v.title}</a>{v.error && <div className="text-[11px] text-down">{v.error}</div>}</td>
                  <td className="whitespace-nowrap pr-2 text-xs">{STATUS[v.status] ?? v.status}{v.attempts > 0 && v.status !== "summarized" ? ` · ${v.attempts} lần` : ""}</td>
                  <td className="whitespace-nowrap">{(v.status === "summarized" || v.status === "failed" || v.status === "not_market") && <VideoButtons id={v.video_id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {videos.length === 0 && <p className="py-2 text-sm text-mute">Chưa có video nào. Bấm &quot;Quét ngay&quot; để đọc feed các kênh.</p>}
        </div>
      </Panel>
    </div>
  );
}

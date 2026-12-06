// Video cards of "Nhận định YouTuber": the video is always shown; the summary and stock calls are Premium.
import Link from "next/link";
import { pf } from "@/lib/format";
import { callVerdict, parseSummary, type CallRow, type VideoRow } from "@/lib/youtube";
import { thumbUrl, videoUrl } from "@/lib/youtube/feed";
import type { Action, Direction } from "@/lib/youtube/summarize";
import { ZoneBadge } from "./ui";

export const ACTION_LABEL: Record<Action, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Giữ", WATCH: "Theo dõi" };
const ACTION_CLS: Record<Action, string> = {
  BUY: "border-up/50 bg-up/15 text-up", SELL: "border-down/50 bg-down/15 text-down",
  HOLD: "border-accent/40 bg-accent/10 text-accent", WATCH: "border-line bg-panel-2 text-mute",
};
const DIR: Record<Direction, [string, string]> = {
  up: ["Kỳ vọng tăng", "text-up"], down: ["Kỳ vọng giảm", "text-down"], sideways: ["Đi ngang / tích lũy", "text-ref"], unclear: ["Chưa rõ xu hướng", "text-mute"],
};
const vnDate = (t: number) => new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
const mmss = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };

export const ActionTag = ({ a }: { a: Action }) => <span className={`inline-block rounded border px-1.5 py-px text-[11px] font-semibold ${ACTION_CLS[a]}`}>{ACTION_LABEL[a]}</span>;

/** after-the-fact result of a buy / sell call: stock minus VN-Index after 20 sessions */
function Result({ c }: { c?: CallRow }) {
  if (!c) return null;
  const v = callVerdict(c.action, c.x20);
  if (v == null) return c.action === "BUY" || c.action === "SELL" ? <span className="text-[11px] text-mute">chờ 20 phiên</span> : null;
  return <span className={`num text-[11px] ${v ? "text-up" : "text-down"}`} title="Chênh lệch so với VN-Index sau 20 phiên">{v ? "✓" : "✗"} {pf(c.x20!, 1, true)} vs VNI</span>;
}

export function VideoCard({ v, channel, calls, premium, zones, highlight }: {
  v: VideoRow; channel: string; calls: CallRow[]; premium: boolean;
  /** the site's own price zone per code, for comparison */
  zones: Map<string, string | null>;
  highlight?: string;
}) {
  const s = parseSummary(v);
  const byCode = new Map(calls.map((c) => [c.code, c]));
  const stocks = s ? [...s.stocks].sort((a, b) => Number(b.code === highlight) - Number(a.code === highlight)) : [];
  return (
    <article className="rounded-xl border border-line bg-panel p-3 sm:p-4">
      <div className="flex gap-3">
        <a href={videoUrl(v.video_id)} target="_blank" rel="noopener noreferrer" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(v.video_id)} alt="" width={160} height={90} loading="lazy" className="h-[68px] w-[120px] rounded-md object-cover sm:h-[90px] sm:w-[160px]" />
        </a>
        <div className="min-w-0 flex-1">
          <a href={videoUrl(v.video_id)} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-sm font-semibold hover:text-accent">{v.title}</a>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-mute">
            <span className="text-ink/80">{channel}</span><span>{vnDate(v.published_at)}</span>
            {v.was_live ? <span className="rounded border border-down/40 px-1 text-down">LIVE</span> : null}
            {v.length_sec ? <span>{mmss(v.length_sec)}</span> : null}
          </div>
          {s && premium && (
            <div className={`mt-1.5 text-xs font-semibold ${DIR[s.market.direction][1]}`}>Thị trường: {DIR[s.market.direction][0]}</div>
          )}
          {!s && <div className="mt-1.5 text-[11px] text-mute">{v.status === "waiting_live" ? "Đang livestream, sẽ tóm tắt khi kết thúc." : v.status === "failed" ? "Chưa tóm tắt được video này." : "Đang chờ tóm tắt…"}</div>}
          {s && !premium && <div className="mt-1.5 text-[11px] text-ref">🔒 {s.stocks.length ? `${s.stocks.length} mã được nhận định` : "Tóm tắt nhận định"} · Premium</div>}
        </div>
      </div>
      {s && premium && (
        <div className="mt-3 space-y-3">
          {s.market.text && <p className="text-sm leading-relaxed">{s.market.text}</p>}
          {s.summary.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink/90">{s.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {stocks.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-[11px] text-mute">
                  <tr className="border-b border-line"><th className="py-1 font-normal">Mã</th><th className="font-normal">Khuyến nghị</th><th className="font-normal">Lý do (theo video)</th><th className="font-normal" title="Vùng giá theo chấm điểm của VN Stock Lens">Vùng giá (web)</th><th className="font-normal">Kết quả</th></tr>
                </thead>
                <tbody>
                  {stocks.map((c) => (
                    <tr key={c.code} className={`border-b border-line/50 align-top last:border-0 ${c.code === highlight ? "bg-accent/5" : ""}`}>
                      <td className="py-1.5 pr-2"><Link href={`/co-phieu/${c.code}`} className="font-semibold hover:text-accent">{c.code}</Link></td>
                      <td className="whitespace-nowrap pr-2"><ActionTag a={c.action} /></td>
                      <td className="pr-2 text-xs leading-relaxed">
                        {c.reason}
                        {c.price_note && <div className="text-mute">{c.price_note}</div>}
                        <a href={videoUrl(v.video_id, c.at_sec)} target="_blank" rel="noopener noreferrer" className="text-[11px] text-accent hover:underline">▶ {mmss(c.at_sec)}</a>
                      </td>
                      <td className="whitespace-nowrap pr-2">{zones.get(c.code) ? <ZoneBadge zone={zones.get(c.code)!} size="sm" /> : <span className="text-[11px] text-mute">—</span>}</td>
                      <td className="whitespace-nowrap"><Result c={byCode.get(c.code)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {stocks.length === 0 && <p className="text-xs text-mute">Video không đưa ra khuyến nghị mua/bán mã cụ thể.</p>}
        </div>
      )}
    </article>
  );
}

export function YtLocked({ user, next }: { user: boolean; next: string }) {
  return (
    <div className="rounded-xl border border-ref/40 bg-ref/5 p-4 text-center">
      <div className="text-sm font-semibold text-ref">★ Tính năng Premium</div>
      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink/80">
        Xem tóm tắt nhận định thị trường của từng video, các mã YouTuber khuyên mua/bán kèm lý do và mốc thời gian, so với vùng giá của web, và tỷ lệ đúng của từng kênh.
      </p>
      {user ? (
        <p className="mt-2 text-xs text-mute">Tài khoản của bạn đang dùng gói miễn phí. Gói Premium sắp mở đăng ký.</p>
      ) : (
        <Link href={`/dang-nhap?next=${encodeURIComponent(next)}`} className="mt-2 inline-block rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs text-accent">Đăng nhập</Link>
      )}
    </div>
  );
}

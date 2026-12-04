import Link from "next/link";
import { redirect } from "next/navigation";
import WatchlistManager, { LogoutButton, type WatchRow } from "@/components/WatchlistManager";
import { Panel } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { getScore } from "@/lib/cache";
import { getStockList } from "@/lib/providers";
import { ZONE_LABEL, type Zone } from "@/lib/scoring/zone";
import { shortCompany } from "@/lib/search";
import { botEnabled, botUsername } from "@/lib/telegram";
import { listWatch, recentEvents, watchLimit, type SignalEvent } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata = { title: "Theo dõi — VN Stock Lens" };

const SIGNAL_VI: Record<string, string> = { BUY: "Mua", SELL: "Bán", HOLD: "Theo dõi" };
const KIND_VI: Record<string, string> = { zone: "Vùng giá", short: "Ngắn hạn", long: "Dài hạn" };
const label = (e: SignalEvent, v: string | null) => (e.kind === "zone" ? ZONE_LABEL[v as Zone] ?? v : SIGNAL_VI[v ?? ""] ?? v) ?? "—";

export default async function WatchPage() {
  const u = await currentUser();
  if (!u) redirect("/dang-nhap?next=/theo-doi");
  const codes = listWatch(u.id);
  const names = new Map((await getStockList().catch(() => [])).map((s) => [s.code, s.companyName]));
  const rows: WatchRow[] = codes.map((c) => {
    const s = getScore(c);
    return {
      code: c, company: shortCompany(names.get(c) ?? s?.name ?? ""), close: s?.close ?? null, changePct: s?.change_pct ?? null,
      zone: s?.zone ?? null, shortSignal: s?.short_signal ?? null, longSignal: s?.long_signal ?? null,
    };
  });
  const events = recentEvents(codes, Date.now() - 30 * 86400e3);
  const lim = watchLimit(u);
  const bot = botEnabled() ? await botUsername().catch(() => null) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-accent/20 font-semibold uppercase text-accent">{u.name.slice(0, 1)}</span>
        <div className="min-w-0">
          <div className="font-medium">{u.name}</div>
          <div className="text-xs text-mute">
            Telegram{u.username ? ` @${u.username}` : ""} · Gói {u.plan === "premium" ? "Premium" : "miễn phí"}
            {Number.isFinite(lim) && ` · ${codes.length}/${lim} mã`}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {bot && <a href={`https://t.me/${bot}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-line px-3 py-1 text-xs text-mute hover:bg-panel-2 hover:text-ink">Mở bot @{bot}</a>}
          <LogoutButton />
        </div>
      </div>

      <Panel title="Danh sách theo dõi">
        <p className="mb-4 text-xs leading-relaxed text-mute">
          Sau mỗi phiên, bot Telegram nhắn cho bạn khi một mã trong danh sách <b className="text-ink">đổi vùng giá</b> (vào vùng mua, gần đáy, gần đỉnh, vùng bán…)
          hoặc <b className="text-ink">đổi tín hiệu</b> ngắn hạn / dài hạn. Bạn cũng có thể quản lý danh sách ngay trong bot bằng /them, /xoa, /ds.
        </p>
        <WatchlistManager rows={rows} limit={Number.isFinite(lim) ? lim : null} alertsOn={!!u.alerts_on} />
      </Panel>

      <Panel title="Thay đổi gần đây" right={<span className="text-xs text-mute">30 ngày, các mã đang theo dõi</span>}>
        {events.length === 0 ? (
          <p className="text-sm text-mute">Chưa có thay đổi nào. Cảnh báo được ghi nhận sau mỗi lần quét cuối phiên.</p>
        ) : (
          <ul className="divide-y divide-line/50 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <span className="num w-12 text-xs text-mute">{new Date(e.at + 7 * 3600e3).toISOString().slice(5, 10).split("-").reverse().join("/")}</span>
                <Link href={`/co-phieu/${e.code}`} className="w-12 font-semibold hover:text-accent">{e.code}</Link>
                <span className="text-mute">{KIND_VI[e.kind]}:</span>
                <span>{label(e, e.prev)} → <b>{label(e, e.next)}</b></span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

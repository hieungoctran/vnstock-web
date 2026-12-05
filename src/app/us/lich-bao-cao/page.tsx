// US earnings calendar (S&P 500): the call locked before each report and how it turned out. Calls and grades are Premium.
import type { Metadata } from "next";
import Link from "next/link";
import { Panel, tone } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { pf } from "@/lib/format";
import { getUsStock } from "@/lib/us";
import { earningsRecord, listEarnings, nyDate, RANGE_K, reportTime, type EarningsRow, type Record_ } from "@/lib/us/earnings";
import { isPremium } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lịch báo cáo KQKD Mỹ (S&P 500) — VN Stock Lens" };

const TIMING: Record<EarningsRow["timing"], string> = { bmo: "Trước giờ mở cửa", amc: "Sau giờ đóng cửa", unknown: "Chưa rõ giờ" };
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const day = (d: string) => `${DOW[new Date(d + "T12:00:00Z").getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
const usdx = (x: number | null) => (x == null ? "—" : `${x < 0 ? "−" : ""}$${Math.abs(x).toFixed(2)}`);
const vnTime = (t: number) => new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
const rate = (a: number, b: number) => (a + b ? `${Math.round((100 * a) / (a + b))}%` : "–");

export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ ma?: string }> }) {
  const { ma } = await searchParams;
  const only = ma && getUsStock(ma) ? ma.toUpperCase() : null;
  const user = await currentUser();
  const premium = isPremium(user);
  const now = Date.now();
  const today = nyDate(now);
  const pick = (rows: EarningsRow[]) => (only ? rows.filter((r) => r.code === only) : rows);
  const all = pick(listEarnings(nyDate(now, only ? -400 : -60), nyDate(now, 21)));
  const isOut = (e: EarningsRow) => now >= reportTime(e.date, e.timing);
  const upcoming = all.filter((e) => !isOut(e));
  const recent = all.filter((e) => isOut(e) && e.date >= nyDate(now, -7)).reverse();
  const past = all.filter((e) => isOut(e) && e.date < nyDate(now, -7)).reverse().slice(0, only ? 20 : 120);
  const live = earningsRecord("live", only ?? undefined), back = earningsRecord("backtest", only ?? undefined);

  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs text-mute"><Link href="/us" className="text-accent hover:underline">Thị trường US</Link> / Lịch báo cáo KQKD</div>
        <h1 className="mt-1 text-2xl font-bold">Lịch báo cáo kết quả kinh doanh · S&amp;P 500{only && <> · <Link href={`/us/${only}`} className="text-accent">{only}</Link></>}</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-mute">
          Mỗi kỳ báo cáo có một nhận định tự động, <b className="text-ink">khóa trước giờ công bố</b> và không sửa lại: hướng giá (tăng/giảm so với S&amp;P 500) và biên độ dự kiến.
          Sau khi công bố, hệ thống chấm bằng giá thực tế. Hôm nay (giờ New York): {day(today)}.
          {only && <> <Link href="/us/lich-bao-cao" className="text-accent hover:underline">Xem tất cả mã →</Link></>}
        </p>
      </div>

      <TrackRecord live={live} back={back} />

      <Section title={`Sắp công bố (${upcoming.length})`} hint="3 tuần tới. Nhận định được khóa trong vòng 7 ngày trước giờ công bố.">
        {upcoming.length === 0 ? <Empty text="Không có báo cáo nào của S&P 500 trong 3 tuần tới." /> : upcoming.map((e) => <Card key={e.id} e={e} premium={premium} />)}
        {!premium && upcoming.some((e) => e.call_dir) && <Locked user={!!user} />}
      </Section>
      <Section title={`Vừa công bố (${recent.length})`} hint="7 ngày qua. Kết luận chốt sau 5 phiên.">
        {recent.length === 0 ? <Empty text="Chưa có báo cáo nào trong 7 ngày qua." /> : recent.map((e) => <Card key={e.id} e={e} premium={premium} />)}
      </Section>
      <Section title="Đã qua" hint={only ? "Các kỳ trước của mã này." : "60 ngày gần nhất."}>
        {past.length === 0 ? <Empty text="Chưa có dữ liệu." /> : past.map((e) => <Card key={e.id} e={e} premium={premium} />)}
        {!premium && past.length > 0 && <Locked user={!!user} />}
      </Section>

      <details className="rounded-xl border border-line bg-panel p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Cách nhận định và chấm điểm</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-mute">
          <li><b className="text-ink">Hướng:</b> theo điểm kỹ thuật ngắn hạn của mã trước ngày báo cáo (xu hướng và động lượng). Từ +30 trở lên: nghiêng tăng; từ −30 trở xuống: nghiêng giảm; ở giữa: không nhận định.</li>
          <li><b className="text-ink">Biên độ dự kiến:</b> trung bình mức biến động (so với S&amp;P 500) của mã trong tối đa 4 kỳ báo cáo trước. &quot;Trong biên độ&quot; khi biến động thực tế không vượt {RANGE_K}× mức này.</li>
          <li><b className="text-ink">Phản ứng giá:</b> báo cáo trước giờ mở cửa thì tính từ giá đóng cửa hôm trước đến đóng cửa hôm công bố; sau giờ đóng cửa thì từ đóng cửa hôm công bố đến phiên kế tiếp; chưa rõ giờ thì tính trọn 2 phiên. Luôn trừ đi biến động của S&amp;P 500 cùng kỳ.</li>
          <li><b className="text-ink">Kết luận:</b> Đúng/Sai khi biến động vượt ngưỡng nhiễu (trung vị biến động 1 phiên của mã trong 60 phiên trước); nhỏ hơn ngưỡng là Đi ngang (không tính vào tỷ lệ).</li>
          <li><b className="text-ink">Kiểm chứng lại:</b> các kỳ trước khi tính năng ra đời được tính lại bằng đúng quy tắc trên, chỉ dùng giá đến phiên trước ngày báo cáo, và luôn tách riêng khỏi thành tích thật.</li>
          <li>Dữ liệu lịch và EPS: Nasdaq. Giá: Yahoo Finance. Công cụ tham khảo, không phải khuyến nghị đầu tư.</li>
        </ul>
      </details>
    </div>
  );
}

function TrackRecord({ live, back }: { live: Record_; back: Record_ }) {
  const Box = ({ title, value, sub, warn }: { title: string; value: string; sub: string; warn?: boolean }) => (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="text-xs text-mute">{title}</div>
      <div className={`num mt-0.5 text-2xl font-semibold ${warn ? "text-ref" : ""}`}>{value}</div>
      <div className="text-[11px] text-mute">{sub}</div>
    </div>
  );
  const dirRate = (r: Record_) => rate(r.hit, r.miss);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Box title="Thật · hướng đúng" value={dirRate(live)} sub={`${live.hit} đúng · ${live.miss} sai · ${live.flat} đi ngang · ${live.pending} chờ`} />
        <Box title="Thật · trong biên độ" value={rate(live.inRange, live.ranged - live.inRange)} sub={`${live.inRange}/${live.ranged} kỳ`} />
        <Box title="Kiểm chứng lại · hướng" value={dirRate(back)} sub={`${back.hit} đúng · ${back.miss} sai · ${back.flat} đi ngang`} warn />
        <Box title="Kiểm chứng lại · biên độ" value={rate(back.inRange, back.ranged - back.inRange)} sub={`${back.inRange}/${back.ranged} kỳ`} />
      </div>
      <p className="rounded-lg border border-ref/30 bg-ref/5 px-3 py-2 text-xs leading-relaxed text-ink/80">
        <b className="text-ref">Lưu ý:</b> hướng giá sau báo cáo rất khó đoán. Trên ~2.000 kỳ báo cáo S&amp;P 500 trong 12 tháng qua, mọi quy tắc dựa trên giá và kết quả kỳ trước mà chúng tôi thử
        đều chỉ đúng khoảng 47–56%; quy tắc đang dùng là ổn định nhất. Hãy xem phần hướng như một tham khảo yếu. Biên độ dự kiến đáng tin hơn (giúp chọn khối lượng và điểm cắt lỗ).
      </p>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <Panel title={title} right={<span className="text-xs text-mute">{hint}</span>}>
      <div className="space-y-2">{children}</div>
    </Panel>
  );
}
const Empty = ({ text }: { text: string }) => <p className="text-sm text-mute">{text}</p>;

function Card({ e, premium }: { e: EarningsRow; premium: boolean }) {
  const reported = e.eps_actual != null;
  return (
    <div className="rounded-lg border border-line/70 bg-panel-2/30 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="num w-16 text-xs text-mute">{day(e.date)}</span>
        <Link href={`/us/${e.code}`} className="font-semibold hover:text-accent">{e.code}</Link>
        <span className="min-w-0 flex-1 truncate text-xs text-mute">{e.name}</span>
        <span className="rounded border border-line px-1.5 text-[10px] text-mute">{TIMING[e.timing]}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-mute">
        <span>EPS dự báo <b className="num text-ink">{usdx(e.eps_forecast)}</b></span>
        {reported && <span>EPS thực tế <b className="num text-ink">{usdx(e.eps_actual)}</b>{e.surprise != null && <span className={`num ml-1 ${tone(e.surprise)}`}>({e.surprise > 0 ? "+" : ""}{e.surprise.toFixed(1)}%)</span>}</span>}
        {e.r1 != null && <span>Giá <b className={`num ${tone(e.r1)}`}>{pf(e.r1, 1, true)}</b> · so với S&amp;P <b className={`num ${tone(e.x1 ?? 0)}`}>{pf(e.x1, 1, true)}</b>{e.x5 != null && <> · 5 phiên <span className={`num ${tone(e.x5)}`}>{pf(e.x5, 1, true)}</span></>}</span>}
      </div>
      {e.call_dir && (premium ? <Call e={e} /> : (
        <div className="mt-1.5 text-xs text-mute" aria-label="Chỉ dành cho Premium">🔒 Nhận định {e.call_source === "backtest" ? "(kiểm chứng lại)" : "khóa trước giờ công bố"} · kết luận: Premium</div>
      ))}
    </div>
  );
}

function Call({ e }: { e: EarningsRow }) {
  const dir = e.call_dir === "up" ? <b className="text-up">▲ Nghiêng tăng</b> : e.call_dir === "down" ? <b className="text-down">▼ Nghiêng giảm</b> : <b className="text-mute">Không nhận định hướng</b>;
  const v = e.verdict;
  return (
    <div className="mt-1.5 rounded-md border border-line/60 bg-panel px-2.5 py-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {dir}
        {e.exp_move != null && <span className="text-mute">Biên độ dự kiến <b className="num text-ink">±{(e.exp_move * 100).toFixed(1)}%</b></span>}
        {e.call_source === "backtest"
          ? <span className="rounded border border-ref/40 px-1 text-[10px] text-ref">Kiểm chứng lại</span>
          : e.called_at && <span className="text-[11px] text-mute">Khóa lúc {vnTime(e.called_at)} (giờ VN)</span>}
        {v && (
          <span className={`ml-auto rounded px-1.5 py-px font-semibold ${v === "hit" ? "bg-up/15 text-up" : v === "miss" ? "bg-down/15 text-down" : "bg-panel-2 text-mute"}`}>
            {v === "hit" ? "✓ Đúng" : v === "miss" ? "✗ Sai" : "Đi ngang"}{!e.final && " · tạm tính"}
          </span>
        )}
        {e.in_range != null && <span className={`rounded px-1.5 py-px ${e.in_range ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}>{e.in_range ? "Trong biên độ" : "Vượt biên độ"}</span>}
      </div>
      {e.call_note && <div className="mt-0.5 text-[11px] text-mute">{e.call_note}{e.thr != null && ` · ngưỡng nhiễu ±${(e.thr * 100).toFixed(1)}%`}</div>}
    </div>
  );
}

function Locked({ user }: { user: boolean }) {
  return (
    <div className="rounded-xl border border-ref/40 bg-ref/5 p-4 text-center">
      <div className="text-sm font-semibold text-ref">★ Tính năng Premium</div>
      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink/80">
        Xem nhận định hướng và biên độ khóa trước giờ công bố, phản ứng giá thực tế và kết luận đúng/sai cho từng kỳ báo cáo.
      </p>
      {user ? (
        <p className="mt-2 text-xs text-mute">Tài khoản của bạn đang dùng gói miễn phí. Gói Premium sắp mở đăng ký.</p>
      ) : (
        <Link href="/dang-nhap?next=/us/lich-bao-cao" className="mt-2 inline-block rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs text-accent">Đăng nhập</Link>
      )}
    </div>
  );
}

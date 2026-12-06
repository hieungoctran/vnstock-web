// Event calendar for gold / bitcoin / oil: upcoming, just released and past events,
// with the call made before each release and how price actually moved (premium).
import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import {
  getAnalysis, gradeEvents, HORIZONS, listEvents, MAIN_H, trackRecord,
  type Asset, type AssetGrade, type BiasDir, type EventRow, type Verdict,
} from "@/lib/commodities";
import { isPremium } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lịch sự kiện Vàng · BTC · Dầu — Chungkhoan247" };

const ASSETS: Asset[] = ["XAU", "BTC", "OIL"];
const NAME: Record<Asset, string> = { XAU: "Vàng", BTC: "Bitcoin", OIL: "Dầu" };
const DIR: Record<BiasDir, { label: string; cls: string }> = {
  up: { label: "▲ Nghiêng tăng", cls: "border-up/50 bg-up/10 text-up" },
  down: { label: "▼ Nghiêng giảm", cls: "border-down/50 bg-down/10 text-down" },
  mixed: { label: "↕ Hai chiều", cls: "border-ref/50 bg-ref/10 text-ref" },
};
const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  hit: { label: "✓ Đúng", cls: "bg-up text-white" },
  miss: { label: "✗ Sai", cls: "bg-down text-white" },
  flat: { label: "≈ Đi ngang", cls: "bg-panel-2 text-mute border border-line" },
  ungraded: { label: "Không chấm", cls: "bg-panel-2 text-mute border border-line" },
  pending: { label: "Đang chờ giá", cls: "bg-accent/15 text-accent" },
  nodata: { label: "Thiếu dữ liệu", cls: "bg-panel-2 text-mute border border-line" },
};
const VN = 7 * 3600e3;
const when = (t: number) => {
  const d = new Date(t + VN);
  const wd = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getUTCDay()];
  return `${wd} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} · ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};
const dmy = (iso: string) => iso.split("-").reverse().join("/");
const pct = (v: number | undefined, d = 2) => (v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);

export default async function EventCalendarPage({ searchParams }: { searchParams: Promise<{ ma?: string }> }) {
  const { ma } = await searchParams;
  const only = ASSETS.includes(ma?.toUpperCase() as Asset) ? (ma!.toUpperCase() as Asset) : null;
  const user = await currentUser();
  const premium = isPremium(user);
  const analysis = getAnalysis(); // also records the bundled analysis in the history
  // grade anything newly due (bounded: the page never waits more than a few seconds for prices)
  await Promise.race([gradeEvents().catch(() => 0), new Promise((r) => setTimeout(r, 6000))]);

  const now = Date.now();
  const touches = (e: { impact: string; bias?: Partial<Record<Asset, unknown>> }) =>
    !only || !!e.bias?.[only] || e.impact.includes(only) || e.impact.startsWith("Cả 3");
  const rows = listEvents().filter(touches);
  const upcoming = rows.filter((e) => e.at! > now);
  const recent = rows.filter((e) => e.at! <= now && e.at! > now - 36 * 3600e3).reverse();
  const past = rows.filter((e) => e.at! <= now - 36 * 3600e3).reverse();
  const ongoing = analysis.calendar.filter((c) => !c.at).filter((c) => touches(c));
  const rec = trackRecord(rows.filter((e) => e.at! <= now));

  return (
    <div className="space-y-5">
      <div>
        <Link href={`/hang-hoa${only ? `#${only}` : ""}`} className="text-xs text-accent hover:underline">← Vàng · Bitcoin · Dầu</Link>
        <h1 className="mt-1 text-xl font-semibold">Lịch sự kiện & độ chính xác nhận định</h1>
        <p className="mt-1 text-sm leading-relaxed text-mute">
          Mỗi sự kiện kinh tế có nhận định hướng giá <b className="text-ink">được khóa trước giờ ra tin</b>; sau khi tin ra, hệ thống tự đo giá thực tế để chấm đúng/sai.
        </p>
      </div>

      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" role="group" aria-label="Lọc theo tài sản">
        {[null, ...ASSETS].map((a) => (
          <Link key={a ?? "all"} href={a ? `?ma=${a}` : "?"} aria-current={only === a ? "true" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1 text-xs ${only === a ? "border-accent/40 bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>
            {a ? `${a} · ${NAME[a]}` : "Tất cả"}
          </Link>
        ))}
      </div>

      <TrackRecord rec={rec} only={only} premium={premium} />

      <Section title="Sắp diễn ra" hint="Nhận định hiện tại; còn có thể cập nhật đến trước giờ ra tin.">
        {upcoming.length ? upcoming.map((e) => <EventCard key={e.id} e={e} only={only} now={now} show />) : <Empty>Chưa có sự kiện sắp tới.</Empty>}
      </Section>

      <Section title="Vừa ra tin" hint={`Nhận định đã khóa. Giá được đo sau 1 giờ, ${MAIN_H} giờ và 24 giờ; kết luận theo mốc ${MAIN_H} giờ.`}>
        {recent.length ? recent.map((e) => <EventCard key={e.id} e={e} only={only} now={now} show={premium} />) : <Empty>Không có tin nào trong 36 giờ qua.</Empty>}
        {!premium && recent.length > 0 && <Locked user={!!user} />}
      </Section>

      <Section title="Đã qua" hint="Kết quả cuối cùng, không thay đổi nữa.">
        {past.length ? past.map((e) => <EventCard key={e.id} e={e} only={only} now={now} show={premium} />) : <Empty>Lịch sử bắt đầu từ {dmy(analysis.asOf)}; các sự kiện sẽ xuất hiện ở đây sau khi ra tin.</Empty>}
        {!premium && past.length > 0 && <Locked user={!!user} />}
      </Section>

      {ongoing.length > 0 && (
        <Section title="Theo dõi liên tục" hint="Chủ đề không có giờ cố định, không chấm điểm.">
          {ongoing.map((c, i) => (
            <div key={i} className="rounded-xl border border-line bg-panel p-3 sm:p-4">
              <div className="font-medium">{c.event}</div>
              <div className="text-xs text-mute">Ảnh hưởng: {c.impact}</div>
              <BiasList bias={c.bias ?? {}} only={only} />
            </div>
          ))}
        </Section>
      )}

      <details className="rounded-xl border border-line bg-panel p-3 text-sm sm:p-4">
        <summary className="cursor-pointer font-semibold">Cách chấm điểm</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink/85">
          <li>Nhận định được lấy từ bản phân tích <b>cuối cùng nhận được trước giờ ra tin</b> (theo đồng hồ máy chủ). Bản phân tích đến sau giờ tin không thể sửa lại nhận định.</li>
          <li>Giá gốc: giá đóng cửa nến 1 giờ cuối cùng <b>trước</b> giờ ra tin. Biến động đo bằng giá đóng cửa nến 1 giờ sau 1, {MAIN_H} và 24 giờ (vàng GC=F, dầu CL=F, bitcoin BTC-USD, dữ liệu Yahoo Finance).</li>
          <li>Kết luận theo mốc {MAIN_H} giờ: <b>Đúng</b> khi giá đi đúng hướng nhận định và vượt mức nhiễu; <b>Sai</b> khi đi ngược và vượt mức nhiễu; <b>Đi ngang</b> khi biến động nhỏ hơn mức nhiễu (không tính đúng/sai).</li>
          <li>Mức nhiễu = trung vị biến động 1 giờ trong 48 giờ trước tin × √{MAIN_H}. Nhận định &quot;Hai chiều&quot; không chấm.</li>
          <li>Tỷ lệ đúng = Đúng / (Đúng + Sai). Kết quả được chốt sau 24 giờ và không thay đổi nữa.</li>
        </ul>
      </details>
      <p className="text-center text-xs text-mute">Thống kê quá khứ không đảm bảo kết quả tương lai. Không phải khuyến nghị đầu tư.</p>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-xs text-mute">{hint}</p>
      </div>
      <div className="relative space-y-2">{children}</div>
    </section>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-mute">{children}</p>;

function TrackRecord({ rec, only, premium }: { rec: ReturnType<typeof trackRecord>; only: Asset | null; premium: boolean }) {
  const keys = only ? [only] : (["ALL", ...ASSETS] as const);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {keys.map((k) => {
        const r = rec[k];
        const graded = r.hit + r.miss;
        return (
          <div key={k} className="rounded-xl border border-line bg-panel p-3">
            <div className="text-xs text-mute">{k === "ALL" ? "Tổng · tỷ lệ đúng" : `${k} · tỷ lệ đúng`}</div>
            {premium ? (
              <>
                <div className="num mt-0.5 text-2xl font-semibold">{graded ? `${Math.round((r.hit / graded) * 100)}%` : "–"}</div>
                <div className="text-[11px] text-mute">{r.hit} đúng · {r.miss} sai · {r.flat} đi ngang{graded < 10 && graded > 0 ? " · mẫu còn ít" : ""}</div>
              </>
            ) : (
              <div className="mt-1 text-2xl font-semibold text-mute" aria-label="Chỉ dành cho Premium">🔒 ••%</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function BiasList({ bias, only }: { bias: Partial<Record<Asset, { dir: BiasDir; note: string }>>; only: Asset | null }) {
  const items = ASSETS.filter((a) => bias[a] && (!only || a === only));
  if (!items.length) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {items.map((a) => (
        <li key={a} className="text-xs leading-relaxed">
          <span className={`mr-1.5 inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${DIR[bias[a]!.dir].cls}`}>{a} {DIR[bias[a]!.dir].label}</span>
          <span className="text-ink/80">{bias[a]!.note}</span>
        </li>
      ))}
    </ul>
  );
}

function EventCard({ e, only, now, show }: { e: EventRow; only: Asset | null; now: number; show: boolean }) {
  const released = e.at! <= now;
  const assets = ASSETS.filter((a) => e.bias[a] && (!only || a === only));
  return (
    <article className="rounded-xl border border-line bg-panel p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div className="text-xs font-medium text-accent">{when(e.at!)} <span className="text-mute">(giờ VN)</span></div>
        {e.callAsOf && <div className="text-[11px] text-mute">Nhận định từ phân tích {dmy(e.callAsOf)}</div>}
      </div>
      <h3 className="mt-0.5 font-medium">{e.event}</h3>
      <div className="text-xs text-mute">Ảnh hưởng: {e.impact}</div>

      {!released && <BiasList bias={e.bias} only={only} />}

      {released && !show && (
        <p className="mt-2 text-xs text-mute">🔒 Nhận định trước tin · biến động sau 1/4/24 giờ · Đúng/Sai</p>
      )}

      {released && show && (
        <>
          {e.result && (
            <p className="mt-2 rounded-md bg-panel-2 px-2.5 py-1.5 text-xs">
              <b>Kết quả thực tế:</b> {e.result.actual}{e.result.note ? ` — ${e.result.note}` : ""}
            </p>
          )}
          {!assets.length && <p className="mt-2 text-xs text-mute">Sự kiện được thêm sau giờ ra tin nên không có nhận định để chấm.</p>}
          <div className="mt-2 space-y-2">
            {assets.map((a) => <GradeRow key={a} a={a} g={e.grades[a] ?? { dir: e.bias[a]!.dir, note: e.bias[a]!.note, moves: {}, verdict: "pending" }} />)}
          </div>
        </>
      )}
    </article>
  );
}

function GradeRow({ a, g }: { a: Asset; g: AssetGrade }) {
  const thr = g.noisePct != null ? g.noisePct * Math.sqrt(MAIN_H) : null;
  return (
    <div className="rounded-lg border border-line/70 bg-panel-2/40 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">{a}</span>
        <span className="text-[11px] text-mute">Trước tin:</span>
        <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${DIR[g.dir].cls}`}>{DIR[g.dir].label}</span>
        <span className={`ml-auto whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT[g.verdict].cls}`}>{VERDICT[g.verdict].label}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink/75">{g.note}</p>
      <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-[11px]">
        <div className="rounded bg-panel px-1 py-1 text-mute">Giá trước tin<b className="num block text-xs text-ink">{g.p0 != null ? g.p0.toLocaleString("en-US", { maximumFractionDigits: a === "BTC" ? 0 : 2 }) : "–"}</b></div>
        {HORIZONS.map((h) => {
          const m = g.moves[h];
          return (
            <div key={h} className={`rounded px-1 py-1 text-mute ${h === MAIN_H ? "ring-1 ring-accent/40" : ""} bg-panel`}>
              Sau {h} giờ<b className={`num block text-xs ${m == null ? "text-mute" : m > 0 ? "text-up" : m < 0 ? "text-down" : "text-ink"}`}>{pct(m)}</b>
            </div>
          );
        })}
      </div>
      {thr != null && <p className="mt-1 text-[10.5px] text-mute">Mức nhiễu mốc {MAIN_H} giờ: ±{thr.toFixed(2)}%</p>}
    </div>
  );
}

function Locked({ user }: { user: boolean }) {
  return (
    <div className="rounded-xl border border-ref/40 bg-ref/5 p-4 text-center">
      <div className="text-sm font-semibold text-ref">★ Tính năng Premium</div>
      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink/80">
        Xem nhận định trước tin, biến động giá thực tế sau 1/4/24 giờ, kết luận đúng/sai và tỷ lệ chính xác theo từng tài sản.
      </p>
      {user ? (
        <p className="mt-2 text-xs text-mute">Tài khoản của bạn đang dùng gói miễn phí. Gói Premium sắp mở đăng ký.</p>
      ) : (
        <Link href="/dang-nhap?next=/hang-hoa/lich-su-kien" className="mt-2 inline-block rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs text-accent">Đăng nhập</Link>
      )}
    </div>
  );
}

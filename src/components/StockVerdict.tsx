// Verdict blocks shared by the Vietnamese and US stock pages: gauges, criteria tables, backtest, price zone.
import SeriesChart from "@/components/SeriesChart";
import { Gauge, Panel, SCORE_SEGMENTS, SignalBadge, Stat, tone, ZONE_SEGMENTS, ZoneBadge } from "@/components/ui";
import zoneStats from "@/data/zone-backtest.json";
import { CHEAP_POS, ZONE_NOTE, type ZoneResult } from "@/lib/scoring/zone";
import type { Analysis } from "@/lib/analyze";
import { dmy, nf, pf } from "@/lib/format";
import type { BacktestStats, ScoreResult } from "@/lib/types";

export function ZoneCard({ z }: { z: ZoneResult }) {
  return (
    <GaugeCard title="Vùng giá · đáy / đỉnh" badge={<ZoneBadge zone={z.zone} size="sm" />} note={z.zone === "BUY_ZONE" && z.reputation?.ok && z.range && z.range.pos <= CHEAP_POS ? `cty uy tín, giá thấp nhất ${z.range.years} năm: gom dần` : ZONE_NOTE[z.zone]}>
      <Gauge value={z.extremity} segments={ZONE_SEGMENTS} label="Vùng giá" minLabel="Đáy" maxLabel="Đỉnh" />
    </GaugeCard>
  );
}

export function GaugeCard({ title, badge, note, children }: { title: string; badge: React.ReactNode; note: string; children: React.ReactNode }) {
  return (
    <div className="flex w-full min-w-0 flex-col items-center rounded-xl border border-line bg-panel px-1.5 pb-2 pt-2 sm:w-44 sm:px-3 sm:pb-2.5 sm:pt-2.5">
      <div className="w-full text-center text-[10px] leading-tight text-mute sm:text-left sm:text-[11px]">{title}</div>
      <div className="mt-0.5 w-full max-w-[140px]">{children}</div>
      <div className="mt-1.5">{badge}</div>
      <div className="mt-1 hidden text-center text-[10px] leading-snug text-mute sm:block">{note}</div>
    </div>
  );
}

/** -100 (bottom, green) .. +100 (top, red) with the threshold marks. */
export function ZoneBar({ value }: { value: number }) {
  const x = (Math.max(-100, Math.min(100, value)) + 100) / 2;
  return (
    <div className="relative h-2 rounded bg-gradient-to-r from-up/70 via-panel-2 to-down/70">
      <span className="absolute inset-y-0 left-1/4 w-px bg-bg/80" />
      <span className="absolute inset-y-0 left-3/4 w-px bg-bg/80" />
      <span className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-ink shadow" style={{ left: `${x}%` }} />
    </div>
  );
}

export function VerdictCard({ title, r }: { title: string; r: ScoreResult }) {
  return (
    <GaugeCard title={title} badge={<SignalBadge signal={r.signal} size="sm" short />} note={`Độ phủ dữ liệu ${Math.round(r.coverage * 100)}%`}>
      <Gauge value={r.score} segments={SCORE_SEGMENTS} label={title} />
    </GaugeCard>
  );
}

/** `neutral`: points are a position (low/high), not good/bad, so they are not coloured red/green. */
export function CriteriaTable({ r, neutral = false }: { r: ScoreResult; neutral?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-mute">
          <tr><th className="py-1.5 pr-2">Tiêu chí</th><th className="pr-2">Giá trị</th><th className="pr-2 text-right">Điểm</th><th>Giải thích</th></tr>
        </thead>
        <tbody>
          {r.criteria.map((c) => (
            <tr key={c.name} className="border-t border-line/60 align-top">
              <td className="py-2 pr-2"><div className="text-[11px] text-mute">{c.group}</div>{c.name}</td>
              <td className="num py-2 pr-2 whitespace-nowrap">{c.value}</td>
              <td className={`num py-2 pr-2 text-right font-semibold whitespace-nowrap ${neutral ? "text-ink" : tone(c.points)}`}>{c.points > 0 ? "+" : ""}{c.points}<span className="font-normal text-mute">/{c.max}</span></td>
              <td className="py-2 text-mute">{c.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BacktestTable({ stats }: { stats: BacktestStats[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-mute">
        <tr><th className="py-1">Nắm giữ</th><th>Tín hiệu</th><th className="text-right">Số lần</th><th className="text-right">Tỷ lệ đúng</th><th className="text-right">LN TB</th></tr>
      </thead>
      <tbody>
        {stats.flatMap((s) => [
          <tr key={`${s.horizon}b`} className="border-t border-line/60">
            <td className="py-1.5" rowSpan={3}>{s.horizon} phiên</td><td><SignalBadge signal="BUY" size="sm" /></td>
            <td className="num text-right">{s.buy.count}</td><td className={`num text-right ${s.buy.winRate >= 0.55 ? "text-up" : s.buy.winRate < 0.45 ? "text-down" : ""}`}>{pf(s.buy.winRate, 0)}</td>
            <td className={`num text-right ${tone(s.buy.avgReturn)}`}>{pf(s.buy.avgReturn, 1, true)}</td>
          </tr>,
          <tr key={`${s.horizon}s`}>
            <td><SignalBadge signal="SELL" size="sm" /></td>
            <td className="num text-right">{s.sell.count}</td><td className={`num text-right ${s.sell.winRate >= 0.55 ? "text-up" : s.sell.winRate < 0.45 ? "text-down" : ""}`}>{pf(s.sell.winRate, 0)}</td>
            <td className={`num text-right ${tone(-s.sell.avgReturn)}`}>{pf(s.sell.avgReturn, 1, true)}</td>
          </tr>,
          <tr key={`${s.horizon}a`} className="text-mute">
            <td className="text-xs">Mọi phiên</td><td /><td /><td className="num text-right">{pf(s.baseline.avgReturn, 1, true)}</td>
          </tr>,
        ])}
      </tbody>
    </table>
  );
}

export function Verdict({ a, us = false }: { a: Analysis; us?: boolean }) {
  const p = a.plan;
  return (
    <div className="space-y-5">
    <ZonePanel z={a.zone} us={us} />
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <Panel title="Ngắn hạn (1–4 tuần): chấm điểm kỹ thuật" right={<SignalBadge signal={a.short.signal} />}>
          <CriteriaTable r={a.short} />
          <p className="mt-3 text-xs text-mute">Tổng điểm quy về thang −100…+100. ≥ +40: BUY, ≤ −40: SELL, ở giữa: THEO DÕI.</p>
        </Panel>
        {p && (
          <Panel title="Kế hoạch tham khảo (theo ATR 14)">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Vùng mua" value={`${nf(p.entryLow)} – ${nf(p.entryHigh)}`} />
              <Stat label="Cắt lỗ (−2 ATR)" value={nf(p.stopLoss)} tone="down" />
              <Stat label="Mục tiêu (+4 ATR)" value={nf(p.target)} tone="up" />
              <Stat label="ATR(14)" value={`${nf(p.atr)} (${pf(p.atr / a.close)})`} />
            </div>
            <p className="mt-3 text-xs text-mute">
              {a.short.signal === "SELL"
                ? "Tín hiệu SELL: cân nhắc hạ tỷ trọng nếu đang nắm giữ; chưa nên mở vị thế mới."
                : a.short.signal === "BUY"
                ? "Chỉ áp dụng khi tín hiệu BUY; tỷ lệ lợi nhuận/rủi ro 2:1."
                : "Đang THEO DÕI: chờ điểm số vượt +40 trước khi dùng kế hoạch này."}
            </p>
          </Panel>
        )}
        <Panel title="Kiểm chứng lịch sử (backtest ~5 năm)">
          <BacktestTable stats={a.backtest} />
          <p className="mt-3 text-xs text-mute">
            Chạy lại đúng luật chấm điểm ngắn hạn trên dữ liệu quá khứ của mã này. &quot;Tỷ lệ đúng&quot; là tỷ lệ giá tăng sau BUY, hoặc giảm sau SELL.
            Dưới ~55% nghĩa là tín hiệu không tốt hơn may rủi.{us ? "" : " Dữ liệu khối ngoại chỉ có ~120 phiên gần nhất nên phần lớn lịch sử không có tiêu chí này."}
          </p>
        </Panel>
      </div>
      <div className="space-y-5">
        <Panel title="Dài hạn (6–12 tháng+): định giá, chất lượng, tăng trưởng" right={<SignalBadge signal={a.long.signal} />}>
          <CriteriaTable r={a.long} />
        </Panel>
        <Panel title="Điểm ngắn hạn 1 năm qua">
          <SeriesChart data={a.shortHistory.map((h) => ({ time: h.time, value: h.score }))} kind="line" bands={[40, -40]} height={220} />
        </Panel>
      </div>
    </div>
    </div>
  );
}

const ZONE_ROWS: [string, string][] = [
  ["BUY_ZONE", "Vùng mua (đáy đã xác nhận)"],
  ["NEAR_BOTTOM", "Gần đáy (chưa xác nhận)"],
  ["SELL_ZONE", "Vùng bán (đỉnh đã xác nhận)"],
  ["NEAR_TOP", "Gần đỉnh (chưa xác nhận)"],
];

export function ZonePanel({ z, us = false }: { z: ZoneResult; us?: boolean }) {
  const S = zoneStats as unknown as { generatedAt: string; stocks: number; baseline: { up20: number; avg20: number; up60: number; avg60: number }; zones: Record<string, { events: number; up20: number; avg20: number; up60: number; avg60: number } | null> };
  const trendLabel = { UP: "Xu hướng tăng (giá & MA50 trên MA200)", DOWN: "Xu hướng giảm (giá & MA50 dưới MA200)", SIDEWAYS: "Đi ngang / chưa rõ xu hướng" }[z.trend];
  return (
    <Panel title="Vùng giá: có nên mua / bán lúc này?" right={<ZoneBadge zone={z.zone} />}>
      <div className={us ? "" : "grid gap-5 lg:grid-cols-[1fr_1fr]"}>
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-panel-2/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <ZoneBadge zone={z.zone} size="lg" />
              <span className="text-sm text-mute">{trendLabel}</span>
            </div>
            <p className="mt-2 text-sm">{z.advice}</p>
            {z.confirmations.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-mute">{z.confirmations.map((c) => <li key={c}>{c}</li>)}</ul>
            )}
            {z.range && (
              <p className="mt-2 text-xs text-mute">
                Biên giá {z.range.years} năm: thấp nhất <span className="num text-ink">{nf(z.range.low)}</span> – cao nhất <span className="num text-ink">{nf(z.range.high)}</span>;
                giá đang ở <b className={z.range.pos <= CHEAP_POS ? "text-up" : "text-ink"}>{pf(z.range.pos, 0)}</b> biên, cách đáy {pf(z.range.aboveLow, 0, true)}.
              </p>
            )}
            {z.reputation && (z.zone === "RISKY_BOTTOM" || z.zone === "NEAR_BOTTOM" || z.zone === "BUY_ZONE") && (
              <div className="mt-2 text-xs">
                <span className={z.reputation.ok ? "font-semibold text-up" : "font-semibold text-mute"}>{z.reputation.ok ? "Công ty uy tín" : "Chưa đạt tiêu chí công ty uy tín"}</span>
                <ul className="mt-1 space-y-0.5 text-mute">{z.reputation.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
            <div className="mt-3"><ZoneBar value={z.extremity} /></div>
            <div className="mt-1 flex justify-between text-[10px] text-mute"><span>−100 · đáy</span><span>trung tính</span><span>đỉnh · +100</span></div>
          </div>
          <CriteriaTable neutral r={{ score: z.extremity, signal: "HOLD", criteria: z.criteria, coverage: 1 }} />
          <p className="text-xs text-mute">Điểm âm: giá đang thấp so với lịch sử gần (quá bán); dương: đang cao (quá mua). ≤ −50 là vùng đáy, ≥ +50 là vùng đỉnh. &quot;Đã xác nhận&quot; khi 3 phiên gần nhất có tín hiệu đảo chiều (RSI vượt lại 30/70, 2 phiên liên tiếp cùng chiều qua MA5, hoặc phiên khối lượng lớn). Mã có điểm dài hạn âm sẽ không được gắn &quot;Vùng mua&quot; (xếp &quot;Giảm sâu&quot;). Riêng công ty uy tín (vốn điều lệ ≥ 3.000 tỷ, có lãi cả 5 năm gần nhất, niêm yết ≥ 5 năm) có giá nằm trong 25% thấp nhất của biên 3 năm: gắn Vùng mua (vùng bắt đáy, gom dần), không cần chờ tín hiệu bật lên.</p>
        </div>
        {!us && <div>
          <h4 className="mb-2 text-sm font-semibold">Kiểm chứng trên toàn thị trường</h4>
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] text-mute">
              <tr><th className="py-1 font-normal">Trạng thái</th><th className="text-right font-normal">Số lần</th><th className="text-right font-normal">Tăng sau 20 phiên</th><th className="text-right font-normal">LN TB 20p</th><th className="text-right font-normal">LN TB 60p</th></tr>
            </thead>
            <tbody>
              {ZONE_ROWS.map(([k, label]) => {
                const s = S.zones[k];
                if (!s) return null;
                return (
                  <tr key={k} className={`border-t border-line/60 ${z.zone === k ? "bg-accent/10" : ""}`}>
                    <td className="py-1.5">{label}</td>
                    <td className="num text-right text-mute">{nf(s.events, 0)}</td>
                    <td className={`num text-right ${s.up20 >= 0.55 ? "text-up" : s.up20 < 0.47 ? "text-down" : ""}`}>{pf(s.up20, 0)}</td>
                    <td className={`num text-right ${tone(s.avg20)}`}>{pf(s.avg20, 1, true)}</td>
                    <td className={`num text-right ${tone(s.avg60)}`}>{pf(s.avg60, 1, true)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-line/60 text-mute">
                <td className="py-1.5">Mua bất kỳ ngày nào (đối chứng)</td><td />
                <td className="num text-right">{pf(S.baseline.up20, 0)}</td>
                <td className="num text-right">{pf(S.baseline.avg20, 1, true)}</td>
                <td className="num text-right">{pf(S.baseline.avg60, 1, true)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-3 text-xs leading-relaxed text-mute">
            Chạy lại đúng luật này trên {nf(S.stocks, 0)} mã (thanh khoản ≥ 5 tỷ/phiên), dữ liệu ~2022–2026, cập nhật {dmy(S.generatedAt)}.
            <b className="text-ink"> Vùng mua đã xác nhận</b> cho kết quả tốt hơn rõ rệt so với mua ngẫu nhiên; vùng gần đáy chưa xác nhận chỉ nhỉnh hơn một chút, nên cần chờ xác nhận.
            <b className="text-ink"> Vùng đỉnh</b> dự báo giảm giá kém: nên hiểu là &quot;đừng mua đuổi&quot; hơn là &quot;chắc chắn sẽ giảm&quot;.
            Năm 2023 vùng mua kém hơn thị trường ở mốc 20 phiên; quá khứ không đảm bảo tương lai.
          </p>
        </div>}
      </div>
    </Panel>
  );
}


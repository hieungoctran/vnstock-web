import type { Metadata } from "next";
import AutoRefresh from "@/components/AutoRefresh";
import PriceChart from "@/components/PriceChart";
import SeriesChart from "@/components/SeriesChart";
import WarrantTable from "@/components/WarrantTable";
import { Panel, tone } from "@/components/ui";
import { getBasisHistory, getFuturesBoard, warrantUnderlyings, type FutureContract, type FuturesBoard } from "@/lib/derivatives";
import { dmy, nf, pf } from "@/lib/format";
import { getChartBars } from "@/lib/providers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Phái sinh", alternates: { canonical: "/phai-sinh" }, description: "Hợp đồng tương lai VN30 (VN30F): giá, chênh lệch cơ sở, khối lượng, ngày đáo hạn và nhận định phái sinh hằng ngày." };

const EMPTY = (index: "VN30" | "VN100"): FuturesBoard => ({ index, indexQuote: null, multiplier: 100_000, contracts: [] });

export default async function DerivativesPage() {
  const [vn30, vn100, basis, f1Bars, unds] = await Promise.all([
    getFuturesBoard("VN30").catch(() => EMPTY("VN30")),
    getFuturesBoard("VN100").catch(() => EMPTY("VN100")),
    getBasisHistory(120).catch(() => []),
    getChartBars("VN30F1M", "D").catch(() => []),
    warrantUnderlyings().catch(() => []),
  ]);
  const f1 = vn30.contracts[0];
  const lastBasis = basis.at(-1)?.value;
  const avgBasis = basis.length ? basis.reduce((s, b) => s + b.value, 0) / basis.length : null;

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      <div>
        <h1 className="text-xl font-semibold">Thị trường phái sinh</h1>
        <p className="mt-1 text-sm text-mute">Hợp đồng tương lai chỉ số VN30 / VN100 (HNX) và chứng quyền có bảo đảm (HOSE). Trong giờ giao dịch trang tự cập nhật mỗi 30 giây.</p>
      </div>

      {/* VN30 futures board */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs text-mute">Chỉ số cơ sở</div>
          <div className="mt-0.5 font-semibold">VN30</div>
          <div className="num mt-2 text-2xl font-semibold">{nf(vn30.indexQuote?.price)}</div>
          <div className={`num text-sm ${tone(vn30.indexQuote?.change ?? 0)}`}>
            {vn30.indexQuote ? <>{vn30.indexQuote.change > 0 ? "+" : ""}{nf(vn30.indexQuote.change)} ({pf(vn30.indexQuote.changePct, 2, true)})</> : "—"}
          </div>
        </div>
        {vn30.contracts.map((c) => <ContractCard key={c.code} c={c} />)}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <Panel title="VN30F1M — hợp đồng tháng gần nhất" right={f1?.expiry ? <span className="text-xs text-mute">Đáo hạn {dmy(f1.expiry)}</span> : null}>
          {f1Bars.length ? <PriceChart symbol="VN30F1M" bars={f1Bars} height={440} /> : <p className="text-sm text-mute">Chưa có dữ liệu.</p>}
        </Panel>
        <div className="space-y-5">
          <Panel title="Basis F1M (điểm)">
            <div className="mb-2 flex items-baseline justify-between text-sm">
              <span className="text-mute">Hiện tại</span>
              <span className={`num text-lg font-semibold ${tone(lastBasis ?? 0)}`}>{lastBasis != null ? `${lastBasis > 0 ? "+" : ""}${nf(lastBasis)}` : "—"}</span>
            </div>
            <div className="mb-3 flex items-baseline justify-between text-xs text-mute">
              <span>TB 120 phiên</span><span className="num">{avgBasis != null ? nf(avgBasis) : "—"}</span>
            </div>
            <SeriesChart data={basis} kind="histogram" height={150} />
            <p className="mt-2 text-[11px] leading-relaxed text-mute">
              Basis = giá F1M − VN30 lúc đóng cửa. Basis âm sâu (giá tương lai thấp hơn chỉ số) thường phản ánh tâm lý bi quan / phòng hộ bán; dương phản ánh kỳ vọng tăng.
              Basis hội tụ về 0 vào ngày đáo hạn.
            </p>
          </Panel>
          <Panel title="Hợp đồng VN100">
            <table className="w-full text-sm">
              <tbody>
                {vn100.contracts.map((c) => (
                  <tr key={c.code} className="border-b border-line/50 last:border-0">
                    <td className="py-1.5 font-semibold">{c.code}</td>
                    <td className="num text-right">{nf(c.quote?.price)}</td>
                    <td className={`num text-right text-xs ${tone(c.quote?.changePct ?? 0)}`}>{pf(c.quote?.changePct, 2, true)}</td>
                    <td className="num text-right text-xs text-mute">{c.quote ? nf(c.quote.volume, 0) : "—"} HĐ</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-mute">VN100: {nf(vn100.indexQuote?.price)} <span className={tone(vn100.indexQuote?.changePct ?? 0)}>{pf(vn100.indexQuote?.changePct, 2, true)}</span> · thanh khoản thấp hơn nhiều so với VN30.</p>
          </Panel>
        </div>
      </div>

      <Panel title="Chứng quyền có bảo đảm (CW)">
        {unds.length ? <WarrantTable underlyings={unds} initial={unds[0].code} /> : <p className="text-sm text-mute">Không tải được danh sách chứng quyền.</p>}
      </Panel>

      <Panel title="Kiến thức nhanh">
        <div className="grid gap-5 text-sm leading-relaxed text-mute md:grid-cols-2">
          <div>
            <h4 className="mb-1 font-semibold text-ink">Hợp đồng tương lai VN30</h4>
            <ul className="list-disc space-y-1 pl-5">
              <li>1 điểm = {nf(vn30.multiplier, 0)} đ. VD: VN30F1M tăng 10 điểm thì 1 hợp đồng lãi/lỗ {nf(vn30.multiplier * 10, 0)} đ.</li>
              <li>Có thể mua (Long) hoặc bán (Short) trước; giao dịch T+0, đóng vị thế ngay trong phiên.</li>
              <li>Ký quỹ ban đầu chỉ khoảng 13–20% giá trị hợp đồng ⇒ đòn bẩy cao, lỗ có thể vượt số tiền ký quỹ nếu không cắt lỗ.</li>
              <li>Đáo hạn vào thứ Năm thứ ba của tháng đáo hạn, thanh toán bằng tiền theo giá đóng cửa VN30.</li>
              <li>Mã F1M/F2M luôn trỏ tới hợp đồng tháng gần nhất/kế tiếp, F1Q/F2Q tới hai tháng cuối quý kế tiếp.</li>
            </ul>
          </div>
          <div>
            <h4 className="mb-1 font-semibold text-ink">Chứng quyền có bảo đảm</h4>
            <ul className="list-disc space-y-1 pl-5">
              <li>Quyền (không phải nghĩa vụ) mua cổ phiếu cơ sở ở giá thực hiện, do công ty chứng khoán phát hành; tại VN hiện chỉ có chứng quyền mua, kiểu châu Âu, thanh toán bằng tiền.</li>
              <li>Giá CW giảm dần theo thời gian (time decay), giảm nhanh khi gần đáo hạn.</li>
              <li>Lỗ tối đa là số tiền mua CW, nhưng mất trắng nếu đáo hạn ở trạng thái OTM là chuyện thường gặp.</li>
              <li>Ưu tiên CW còn nhiều thời gian, thanh khoản tốt và &quot;cách hòa vốn&quot; nhỏ.</li>
            </ul>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function ContractCard({ c }: { c: FutureContract }) {
  const q = c.quote;
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center justify-between text-xs text-mute">
        <span>{c.label}</span>
        {c.daysLeft != null && <span className={c.daysLeft <= 5 ? "text-ref" : ""} title={c.expiry ? `Đáo hạn ${dmy(c.expiry)}` : undefined}>còn {c.daysLeft} ngày</span>}
      </div>
      <div className="mt-0.5 font-semibold">{c.code} <span className="text-[11px] font-normal text-mute">{c.contract}</span></div>
      <div className="num mt-2 text-2xl font-semibold">{nf(q?.price)}</div>
      <div className={`num text-sm ${tone(q?.change ?? 0)}`}>{q ? <>{q.change > 0 ? "+" : ""}{nf(q.change)} ({pf(q.changePct, 2, true)})</> : "—"}</div>
      <dl className="mt-3 grid grid-cols-3 gap-1 border-t border-line/60 pt-2 text-[11px]">
        <div><dt className="text-mute">Basis</dt><dd className={`num ${tone(c.basis ?? 0)}`}>{c.basis != null ? `${c.basis > 0 ? "+" : ""}${nf(c.basis, 1)}` : "—"}</dd></div>
        <div><dt className="text-mute">KL</dt><dd className="num">{q ? nf(q.volume, 0) : "—"}</dd></div>
        <div><dt className="text-mute">OI</dt><dd className="num">{c.openInterest != null ? nf(c.openInterest, 0) : "—"}</dd></div>
      </dl>
    </div>
  );
}

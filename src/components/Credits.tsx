// Footer credits: who built the site, and how to reach him for a free consultation.
import Image from "next/image";
import qr from "@/assets/zalo-qr.png";

const PHONE = "0969318897";
const ZALO = `https://zalo.me/${PHONE}`;

export default function Credits() {
  return (
    <section className="mt-4 flex flex-col gap-4 rounded-xl border border-line bg-panel p-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Thông tin tác giả">
      <div className="space-y-2 text-sm text-ink">
        <div><span className="text-mute">Vibe Coder:</span> <b>Hiếu Trần</b></div>
        <div>
          <div className="font-semibold text-accent">Nhận tư vấn miễn phí</div>
          <div className="mt-0.5">
            <span className="text-mute">Zalo:</span> Mr Hiếu –{" "}
            <a href={ZALO} target="_blank" rel="noopener noreferrer" className="num font-medium text-accent hover:underline">{PHONE}</a>
          </div>
        </div>
        <a href={ZALO} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/25">
          Nhắn Zalo ngay →
        </a>
      </div>
      <figure className="flex items-center gap-3 sm:flex-col sm:gap-1">
        <Image src={qr} alt={`Mã QR Zalo của Hiếu Trần (${PHONE})`} width={120} height={120} unoptimized className="rounded-lg bg-white p-1.5" />
        <figcaption className="text-[11px] text-mute sm:text-center">Quét mã để kết bạn Zalo</figcaption>
      </figure>
    </section>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, SignalBadge, tone } from "@/components/ui";
import { listScores } from "@/lib/cache";
import { nf, pf } from "@/lib/format";
import { CATEGORY_LABEL, getMarketNews, getNewsDetail } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = await getNewsDetail(id);
  if (!n) return { title: "Tin tức", robots: { index: false } };
  return {
    title: n.title, description: n.summary.slice(0, 160),
    alternates: { canonical: `/tin-tuc/${id}` },
    openGraph: { type: "article", title: n.title, description: n.summary.slice(0, 160), publishedTime: n.publishedAt, images: n.image ? [n.image] : undefined },
  };
}

const fullTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

export default async function NewsDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = await getNewsDetail(id);
  if (!n) notFound();
  const scores = new Map(listScores().map((s) => [s.code, s]));
  const { items } = await getMarketNews();
  const latest = items.filter((x) => x.id !== n.id && x.category !== "cong-bo").slice(0, 10);
  const related = n.tickers.length ? items.filter((x) => x.id !== n.id && x.tickers.some((t) => n.tickers.includes(t))).slice(0, 6) : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <article className="min-w-0">
        <Link href="/tin-tuc" className="text-sm text-mute hover:text-accent">← Tất cả tin tức</Link>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-mute">
          <span className="rounded bg-panel-2 px-1.5 py-0.5">{CATEGORY_LABEL[n.category]}</span>
          <span>{n.source}</span>
          <span className="num">{fullTime(n.publishedAt)}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold leading-snug">{n.title}</h1>

        {n.html ? (
          <div className="article mt-5" dangerouslySetInnerHTML={{ __html: n.html }} />
        ) : (
          <div className="mt-5 space-y-4">
            {n.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={n.image} alt="" className="w-full max-w-2xl rounded-lg object-cover" />
            )}
            {n.summary && <p className="text-lg leading-relaxed text-ink/90">{n.summary}</p>}
            <p className="text-sm text-mute">Đây là phần tóm tắt từ {n.source}. Toàn văn bài viết thuộc bản quyền của {n.source}, mời đọc tại trang gốc.</p>
          </div>
        )}

        {n.attachments.length > 0 && (
          <div className="mt-6 space-y-2">
            <h3 className="text-sm font-semibold">Tệp đính kèm</h3>
            {n.attachments.map((a) => (
              <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-accent hover:text-accent">
                <span>📄</span><span className="truncate">{a.name}</span>
              </a>
            ))}
          </div>
        )}

        <a href={n.link} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-md bg-accent/15 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/25">
          Đọc bài gốc tại {n.source} ↗
        </a>
      </article>

      <aside className="space-y-5">
        {n.tickers.length > 0 && (
          <Panel title="Mã liên quan">
            <ul className="space-y-2 text-sm">
              {n.tickers.map((t) => {
                const s = scores.get(t);
                return (
                  <li key={t}>
                    <Link href={`/co-phieu/${t}`} className="flex items-center gap-2 rounded-md p-1.5 hover:bg-panel-2">
                      <span className="w-10 font-semibold">{t}</span>
                      {s ? (
                        <>
                          <span className="num">{nf(s.close)}</span>
                          <span className={`num text-xs ${tone(s.change_pct)}`}>{pf(s.change_pct, 1, true)}</span>
                          <span className="ml-auto flex gap-1"><SignalBadge signal={s.short_signal} size="sm" /></span>
                        </>
                      ) : <span className="ml-auto text-xs text-mute">Xem phân tích →</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] text-mute">Tín hiệu ngắn hạn từ lần quét gần nhất.</p>
          </Panel>
        )}
        {related.length > 0 && <NewsList title="Tin cùng mã" items={related} />}
        <NewsList title="Tin mới nhất" items={latest} />
      </aside>
    </div>
  );
}

function NewsList({ title, items }: { title: string; items: { id: string; title: string; source: string; publishedAt: string }[] }) {
  return (
    <Panel title={title}>
      <ul className="space-y-3 text-sm">
        {items.map((x) => (
          <li key={x.id}>
            <Link href={`/tin-tuc/${x.id}`} className="line-clamp-2 hover:text-accent">{x.title}</Link>
            <div className="mt-0.5 text-[11px] text-mute">{x.source} · {new Date(x.publishedAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })}</div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

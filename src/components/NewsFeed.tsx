"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MarketNews, NewsCategory } from "@/lib/news";
import { fold } from "@/lib/search";

const CATS: { k: NewsCategory | "all"; l: string }[] = [
  { k: "all", l: "Tất cả" },
  { k: "thi-truong", l: "Thị trường" },
  { k: "nhan-dinh", l: "Nhận định & báo cáo" },
  { k: "cong-bo", l: "Công bố thông tin" },
  { k: "doanh-nghiep", l: "Doanh nghiệp" },
];
const CAT_STYLE: Record<NewsCategory, string> = {
  "thi-truong": "text-accent bg-accent/10",
  "nhan-dinh": "text-up bg-up/10",
  "cong-bo": "text-ref bg-ref/10",
  "doanh-nghiep": "text-[#c084fc] bg-[#c084fc]/10",
};
const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.k, c.l])) as Record<NewsCategory, string>;

const POLL_MS = 60_000;
const vnDay = (iso: string | number) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10);

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" });
}
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });

interface Props {
  initial: MarketNews[];
  initialFetchedAt: number;
  mode: "compact" | "full";
  limit?: number;
  initialQuery?: string;
}

export default function NewsFeed({ initial, initialFetchedAt, mode, limit = 12, initialQuery = "" }: Props) {
  const [items, setItems] = useState(initial);
  const [fetchedAt, setFetchedAt] = useState(initialFetchedAt);
  const [failed, setFailed] = useState<string[]>([]);
  const [now, setNow] = useState(initialFetchedAt);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [cat, setCat] = useState<NewsCategory | "all">(mode === "compact" ? "thi-truong" : "all");
  const [scope, setScope] = useState<"today" | "3d" | "all">(initialQuery ? "all" : "today");
  const [q, setQ] = useState(initialQuery);
  const [source, setSource] = useState("");
  const [shown, setShown] = useState(40);
  const known = useRef(new Set(initial.map((n) => n.id)));

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/news", { cache: "no-store" });
      const j: { items: MarketNews[]; fetchedAt: number; failed: string[] } = await r.json();
      const added = j.items.filter((n) => !known.current.has(n.id)).map((n) => n.id);
      added.forEach((id) => known.current.add(id));
      if (added.length) setFresh(new Set(added));
      setItems(j.items);
      setFetchedAt(j.fetchedAt);
      setFailed(j.failed);
    } catch { /* keep showing what we have */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    setNow(Date.now());
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, POLL_MS);
    return () => clearInterval(id);
  }, [live, refresh]);

  const today = vnDay(now);
  const todayCount = useMemo(() => items.filter((n) => vnDay(n.publishedAt) === today).length, [items, today]);
  const sources = useMemo(() => [...new Set(items.map((n) => n.source))].sort(), [items]);

  const view = useMemo(() => {
    const s = fold(q.trim());
    let v = items.filter((n) => (cat === "all" || n.category === cat) && (!source || n.source === source)
      && (!s || fold(n.title).includes(s) || fold(n.summary).includes(s) || n.tickers.some((t) => t.toLowerCase() === s)));
    if (mode === "full" && scope !== "all") {
      const minDay = scope === "today" ? today : vnDay(now - 2 * 86400e3);
      v = v.filter((n) => vnDay(n.publishedAt) >= minDay);
    }
    return v;
  }, [items, cat, source, q, scope, mode, today, now]);

  // Home: today's news; if the day has just started and nothing is out yet, fall back to the latest.
  const compactList = useMemo(() => {
    const t = view.filter((n) => vnDay(n.publishedAt) === today);
    return (t.length ? t : view).slice(0, limit);
  }, [view, today, limit]);
  const list = mode === "compact" ? compactList : view.slice(0, shown);

  const header = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-mute">
      <button onClick={() => setLive((l) => !l)} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 hover:text-ink" title="Bật/tắt tự cập nhật mỗi 60 giây">
        <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-down" : "bg-mute"}`} />
        {live ? "LIVE" : "Tạm dừng"}
      </button>
      <span>Cập nhật lúc <b className="num text-ink">{new Date(fetchedAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</b></span>
      <span><b className="text-ink">{todayCount}</b> tin hôm nay</span>
      <button onClick={refresh} disabled={loading} className="hover:text-accent disabled:opacity-50">{loading ? "Đang tải…" : "↻ Làm mới"}</button>
      {failed.length > 0 && <span className="text-ref">Không tải được: {failed.join(", ")}</span>}
    </div>
  );

  const catChips = (
    <div className="flex flex-wrap gap-1.5">
      {CATS.filter((c) => mode === "full" || c.k !== "all").map((c) => (
        <button key={c.k} onClick={() => { setCat(c.k); setShown(40); }}
          className={`rounded-full border px-3 py-1 text-xs ${cat === c.k ? "border-accent bg-accent/15 text-accent" : "border-line text-mute hover:text-ink"}`}>
          {c.l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      {header}
      {catChips}
      {mode === "full" && (
        <div className="flex flex-wrap gap-2">
          <div className="flex overflow-hidden rounded-md border border-line text-xs">
            {([["today", "Hôm nay"], ["3d", "3 ngày"], ["all", "Tất cả"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setScope(k)} className={`px-3 py-1.5 ${scope === k ? "bg-accent/20 text-accent" : "text-mute hover:text-ink"}`}>{l}</button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tiêu đề hoặc mã (VD: HPG)"
            className="w-60 rounded-md border border-line bg-panel px-2 py-1.5 text-sm outline-none focus:border-accent" />
          <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-1.5 text-sm outline-none">
            <option value="">Mọi nguồn</option>{sources.map((s) => <option key={s}>{s}</option>)}
          </select>
          <span className="self-center text-xs text-mute">{view.length} tin</span>
        </div>
      )}

      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-mute">Chưa có tin phù hợp.</p>
      ) : (
        <ul className="divide-y divide-line/60">
          {list.map((n) => (
            <li key={n.id} className={`rounded-md ${fresh.has(n.id) ? "flash" : ""}`}>
              <Link href={`/tin-tuc/${n.id}`} className="group flex gap-3 py-3">
                {mode === "full" && n.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.image} alt="" loading="lazy" className="hidden h-20 w-32 flex-none rounded-md object-cover sm:block" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-mute">
                    <span className="num font-medium text-ink/80">{hhmm(n.publishedAt)}</span>
                    <span>{ago(n.publishedAt, now)}</span>
                    <span className={`rounded px-1.5 py-px ${CAT_STYLE[n.category]}`}>{CAT_LABEL[n.category]}</span>
                    <span>{n.source}</span>
                    {fresh.has(n.id) && <span className="rounded bg-down px-1.5 py-px font-semibold text-white">MỚI</span>}
                  </div>
                  <div className={`mt-1 font-medium group-hover:text-accent ${mode === "compact" ? "line-clamp-2 text-sm" : ""}`}>{n.title}</div>
                  {mode === "full" && n.summary && <p className="mt-1 line-clamp-2 text-sm text-mute">{n.summary}</p>}
                  {n.tickers.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {n.tickers.map((t) => <span key={t} className="rounded border border-line px-1.5 text-[11px] font-semibold text-mute">{t}</span>)}
                    </div>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {mode === "full" && view.length > shown && (
        <button onClick={() => setShown((s) => s + 40)} className="w-full rounded-md border border-line py-2 text-sm text-mute hover:text-ink">Xem thêm</button>
      )}
    </div>
  );
}

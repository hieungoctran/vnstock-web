"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { startNav } from "./NavProgress";
import { buildIndex, search, splitHighlight, type Hit, type SearchItem, shortCompany } from "@/lib/search";

const RECENT_KEY = "vsl:recent";
const MAX_RECENT = 5;
const STALE_MS = 5 * 60_000;

type Row =
  | { kind: "stock"; hit: Hit; section: string }
  | { kind: "news"; query: string; section: string };

function Highlight({ text, ranges }: { text: string; ranges: [number, number][] }) {
  return (
    <>
      {splitHighlight(text, ranges).map(([t, on], i) =>
        on ? <mark key={i} className="rounded-sm bg-accent/25 text-ink">{t}</mark> : <span key={i}>{t}</span>,
      )}
    </>
  );
}

const SIG: Record<string, string> = { BUY: "text-up border-up/40", SELL: "text-down border-down/40", HOLD: "text-ref border-ref/40" };

function readRecent(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; }
}

export default function SearchBox() {
  const router = useRouter();
  const listId = useId();
  const [items, setItems] = useState<SearchItem[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    try {
      const data: SearchItem[] = await fetch("/api/search?v=2").then((r) => r.json());
      setItems(data);
      setLoadedAt(Date.now());
    } catch { /* keep old list */ }
  }, []);

  // Load the list as soon as the page is idle so the first keystroke already has results.
  useEffect(() => {
    setRecent(readRecent());
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(load); else setTimeout(load, 300);
  }, [load]);

  // "/" or Ctrl/Cmd+K focuses the search box from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable;
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, []);

  const index = useMemo(() => (items ? buildIndex(items) : []), [items]);
  const byCode = useMemo(() => new Map((items ?? []).map((x) => [x.c, x])), [items]);

  const rows: Row[] = useMemo(() => {
    const query = q.trim();
    const asHit = (x: SearchItem): Hit => ({ item: x, display: shortCompany(x.n) || x.sn, codeMatch: null, nameMatches: [], score: 0 });
    if (!query) {
      const rec = recent.map((c) => byCode.get(c)).filter((x): x is SearchItem => !!x).map((x) => ({ kind: "stock" as const, hit: asHit(x), section: "Tìm gần đây" }));
      const recSet = new Set(recent);
      const popular = [...(items ?? [])].filter((x) => !recSet.has(x.c)).sort((a, b) => b.liq - a.liq).slice(0, 8 - Math.min(rec.length, 3))
        .map((x) => ({ kind: "stock" as const, hit: asHit(x), section: "Giao dịch sôi động nhất" }));
      return [...rec, ...popular];
    }
    const hits = search(index, query, 8).map((hit) => ({ kind: "stock" as const, hit, section: "Cổ phiếu" }));
    return [...hits, { kind: "news" as const, query, section: "Tin tức" }];
  }, [q, index, items, recent, byCode]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const remember = (code: string) => {
    const next = [code, ...readRecent().filter((c) => c !== code)].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };

  const pick = (row: Row | undefined) => {
    if (!row) {
      const code = q.trim().toUpperCase();
      if (/^[A-Z0-9]{3}$/.test(code)) { remember(code); startNav(); router.push(`/co-phieu/${code}`); close(); }
      return;
    }
    startNav();
    if (row.kind === "news") router.push(`/tin-tuc?q=${encodeURIComponent(row.query)}`);
    else { remember(row.hit.item.c); router.push(`/co-phieu/${row.hit.item.c}`); }
    close();
  };

  const close = () => { setOpen(false); setQ(""); inputRef.current?.blur(); };

  const clearRecent = () => { localStorage.removeItem(RECENT_KEY); setRecent([]); };

  const onFocus = () => {
    setOpen(true);
    if (Date.now() - loadedAt > STALE_MS) load();
  };

  const showList = open && (rows.length > 0 || q.trim());
  let lastSection = "";

  return (
    <div ref={boxRef} className="relative">
      <div className={`flex items-center gap-2 rounded-lg border bg-panel px-3 transition-colors ${open ? "border-accent" : "border-line"}`}>
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 flex-none text-mute"><path fill="currentColor" d="M8.5 3a5.5 5.5 0 0 1 4.38 8.83l3.65 3.64-1.06 1.06-3.64-3.65A5.5 5.5 0 1 1 8.5 3Zm0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" /></svg>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={onFocus}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, rows.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(rows[active]); }
            else if (e.key === "Escape") { e.preventDefault(); if (q) setQ(""); else close(); }
          }}
          placeholder="Tìm mã, tên công ty… (VD: FPT, sữa, ngân hàng)"
          aria-label="Tìm mã cổ phiếu"
          role="combobox"
          aria-expanded={!!showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          className="w-full bg-transparent py-2 text-sm outline-none placeholder:text-mute"
        />
        {q ? (
          <button onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Xoá" className="text-mute hover:text-ink">✕</button>
        ) : (
          <kbd className="hidden rounded border border-line px-1.5 text-[10px] text-mute sm:block">/</kbd>
        )}
      </div>

      {showList && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-80 overflow-hidden rounded-xl border border-line bg-panel shadow-2xl shadow-black/40 sm:w-[26rem]">
          {!items && <div className="px-4 py-3 text-sm text-mute">Đang tải danh sách mã…</div>}
          {items && q.trim() && rows.length === 1 && (
            <div className="px-4 pt-3 text-sm text-mute">Không tìm thấy mã nào khớp với &quot;{q.trim()}&quot;.</div>
          )}
          <ul id={listId} ref={listRef} role="listbox" className="max-h-[26rem] overflow-y-auto py-1">
            {rows.map((row, i) => {
              const header = row.section !== lastSection ? row.section : null;
              lastSection = row.section;
              return (
                <li key={row.kind === "news" ? "news" : `${row.section}-${row.hit.item.c}`} role="presentation">
                  {header && (
                    <div className="flex items-center justify-between px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-mute">
                      {header}
                      {header === "Tìm gần đây" && (
                        <button onMouseDown={(e) => e.preventDefault()} onClick={clearRecent} className="font-normal normal-case tracking-normal hover:text-ink">Xoá</button>
                      )}
                    </div>
                  )}
                  <div
                    id={`${listId}-${i}`}
                    data-idx={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(row)}
                    className={`mx-1 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 ${i === active ? "bg-panel-2" : ""}`}
                  >
                    {row.kind === "news" ? (
                      <>
                        <span className="grid h-8 w-8 flex-none place-items-center rounded-md bg-ref/10 text-ref">✎</span>
                        <span className="text-sm">Tìm <b>&quot;{row.query}&quot;</b> trong tin tức</span>
                        <span className="ml-auto text-xs text-mute">→</span>
                      </>
                    ) : (
                      <StockRow hit={row.hit} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-3 border-t border-line px-3 py-1.5 text-[11px] text-mute">
            <span><kbd className="rounded border border-line px-1">↑</kbd> <kbd className="rounded border border-line px-1">↓</kbd> chọn</span>
            <span><kbd className="rounded border border-line px-1">Enter</kbd> mở</span>
            <span><kbd className="rounded border border-line px-1">Esc</kbd> đóng</span>
            <span className="ml-auto">{items ? `${items.length} mã` : ""}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function StockRow({ hit }: { hit: Hit }) {
  const x = hit.item;
  const chg = x.ch ?? 0;
  return (
    <>
      <div className="w-14 flex-none">
        <div className="font-semibold"><Highlight text={x.c} ranges={hit.codeMatch ? [hit.codeMatch] : []} /></div>
        <div className="flex gap-1 text-[10px] text-mute">
          <span>{x.f}</span>
          {x.v30 === 1 && <span className="text-accent">VN30</span>}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm" title={x.n}><Highlight text={hit.display} ranges={hit.nameMatches} /></div>
        {x.i && <div className="truncate text-[11px] text-mute">{x.i}</div>}
      </div>
      <div className="flex-none text-right">
        {x.p != null ? (
          <>
            <div className="num text-sm">{x.p.toLocaleString("vi-VN")}</div>
            <div className={`num text-[11px] ${chg > 0 ? "text-up" : chg < 0 ? "text-down" : "text-ref"}`}>{chg > 0 ? "+" : ""}{(chg * 100).toFixed(1)}%</div>
          </>
        ) : <div className="text-[11px] text-mute">—</div>}
      </div>
      {x.ss && (
        <span className={`w-11 flex-none rounded border px-1 text-center text-[10px] font-semibold ${SIG[x.ss] ?? ""}`} title="Tín hiệu ngắn hạn">{x.ss}</span>
      )}
    </>
  );
}

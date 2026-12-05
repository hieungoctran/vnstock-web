"use client";
// Quick ticker / company search over the S&P 500 list (client-side, no request).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

export default function UsSearch({ stocks }: { stocks: { code: string; name: string }[] }) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const hits = useMemo(() => {
    const s = q.trim().toUpperCase();
    if (!s) return [];
    const exact = stocks.filter((x) => x.code.startsWith(s));
    const byName = stocks.filter((x) => !x.code.startsWith(s) && x.name.toUpperCase().includes(s));
    return [...exact, ...byName].slice(0, 8);
  }, [q, stocks]);
  return (
    <form className="relative" onSubmit={(e) => { e.preventDefault(); if (hits[0]) router.push(`/us/${hits[0].code}`); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã Mỹ: AAPL, NVDA, Microsoft…" aria-label="Tìm cổ phiếu Mỹ"
        className="w-full rounded-xl border border-line bg-panel px-4 py-2.5 text-sm outline-none placeholder:text-mute focus:border-accent/50" />
      {hits.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
          {hits.map((h) => (
            <li key={h.code}>
              <Link href={`/us/${h.code}`} className="flex gap-3 px-4 py-2 text-sm hover:bg-panel-2">
                <span className="w-16 font-semibold">{h.code}</span><span className="truncate text-mute">{h.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

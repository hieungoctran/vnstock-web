"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ScanStatus } from "@/lib/scan";

export default function ScanPanel({ count, updatedAt, allowScan = true }: { count: number; updatedAt: number | null; allowScan?: boolean }) {
  const router = useRouter();
  const [st, setSt] = useState<ScanStatus | null>(null);

  const poll = useCallback(async () => {
    const s: ScanStatus = await fetch("/api/scan").then((r) => r.json());
    setSt(s);
    return s;
  }, []);

  useEffect(() => { poll(); }, [poll]);
  useEffect(() => {
    if (!st?.running) return;
    const id = setInterval(async () => {
      const s = await poll();
      if (!s.running) { clearInterval(id); router.refresh(); }
      else if (s.done % 20 === 0) router.refresh();
    }, 3000);
    return () => clearInterval(id);
  }, [st?.running, poll, router]);

  const start = async (set: string) => {
    setSt(await fetch("/api/scan", { method: "POST", body: JSON.stringify({ set }) }).then((r) => r.json()));
  };

  const pct = st && st.total ? Math.round((st.done / st.total) * 100) : 0;
  // Time left, from this run's own pace (stocks skipped as already fresh are left out).
  let eta = "";
  if (st?.running && st.startedAt) {
    const worked = st.done - (st.skipped ?? 0);
    const mins = (Date.now() - st.startedAt) / 60000;
    if (worked >= 10 && mins > 0.2) eta = `khoảng ${Math.max(1, Math.round((st.total - st.done) / (worked / mins)))} phút nữa`;
  }
  return (
    <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-mute">
        Đã chấm điểm <b className="text-ink">{count}</b> mã
        {updatedAt ? <> · cập nhật {new Date(updatedAt).toLocaleString("vi-VN")}</> : null}
      </span>
      {st?.running ? (
        <div className="flex min-w-64 items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded bg-panel-2"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
          <span className="num text-xs text-mute">Đang quét {st.set}: {st.done}/{st.total} {st.current ?? ""}</span>
        </div>
      ) : !allowScan ? null : (
        <div className="flex gap-2">
          {[["VN30", "Quét VN30 (~1 phút)"], ["HOSE", "Quét HOSE (~10 phút)"], ["ALL", "Quét toàn thị trường (~30 phút)"]].map(([k, l]) => (
            <button key={k} onClick={() => start(k)} className="rounded-md border border-line px-2.5 py-1 text-xs hover:border-accent hover:text-accent">{l}</button>
          ))}
        </div>
      )}
    </div>
    {st?.running && st.done < st.total * 0.9 && (
      <p className="rounded-md border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-accent">
        Đang chấm điểm toàn thị trường ({st.done}/{st.total} mã{eta ? `, ${eta}` : ""}). Bảng xếp hạng sẽ đầy đủ khi quét xong; trang tự cập nhật.
      </p>
    )}
    </div>
  );
}

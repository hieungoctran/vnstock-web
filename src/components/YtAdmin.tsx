"use client";
// Buttons of the YouTube channel admin page: each posts to /api/admin/youtube, then reloads the server data.
import { useRouter } from "next/navigation";
import { useState } from "react";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/youtube", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? `Lỗi ${r.status}`); return false; }
      router.refresh();
      return true;
    } finally { setBusy(false); }
  };
  return { busy, err, run };
}

export function AddChannel() {
  const { busy, err, run } = useAction();
  const [v, setV] = useState("");
  return (
    <form className="space-y-1" onSubmit={async (e) => { e.preventDefault(); if (await run({ action: "add", input: v })) setV(""); }}>
      <div className="flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Link kênh: youtube.com/@ten-kenh hoặc mã UC…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-panel-2 px-3 py-1.5 text-sm outline-none focus:border-accent" />
        <button disabled={busy || !v.trim()} className="rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-sm text-accent disabled:opacity-50">
          {busy ? "Đang thêm…" : "Thêm kênh"}
        </button>
      </div>
      {err && <p className="text-xs text-down">{err}</p>}
    </form>
  );
}

export function ChannelButtons({ id, enabled }: { id: string; enabled: boolean }) {
  const { busy, err, run } = useAction();
  return (
    <span className="flex items-center gap-2 text-xs">
      <button disabled={busy} onClick={() => run({ action: "toggle", id, on: !enabled })} className="text-accent hover:underline disabled:opacity-50">{enabled ? "Tạm dừng" : "Bật lại"}</button>
      <button disabled={busy} onClick={() => confirm("Xóa kênh này? Các video đã tóm tắt vẫn được giữ.") && run({ action: "remove", id })} className="text-down hover:underline disabled:opacity-50">Xóa</button>
      {err && <span className="text-down">{err}</span>}
    </span>
  );
}

export function VideoButtons({ id }: { id: string }) {
  const { busy, run } = useAction();
  return (
    <span className="flex gap-2 text-xs">
      <button disabled={busy} onClick={() => run({ action: "resummarize", id })} className="text-accent hover:underline disabled:opacity-50" title="Tóm tắt lại từ ghi chép đã có (chỉ tốn Claude)">Tóm tắt lại</button>
      <button disabled={busy} onClick={() => run({ action: "resummarize", id, fresh: true })} className="text-mute hover:underline disabled:opacity-50" title="Cho Gemini xem lại video từ đầu">Xem lại video</button>
    </span>
  );
}

export function RunNow() {
  const { busy, err, run } = useAction();
  return (
    <span className="text-xs">
      <button disabled={busy} onClick={() => run({ action: "run" })} className="text-accent hover:underline disabled:opacity-50">Quét ngay</button>
      {err && <span className="ml-2 text-down">{err}</span>}
    </span>
  );
}

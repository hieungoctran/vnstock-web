"use client";
// Telegram sign-in: open the bot, check the code, confirm; this page notices and continues.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type State = { s: "loading" } | { s: "ready"; code: string; link: string } | { s: "expired" } | { s: "error"; msg: string } | { s: "done" };

export default function LoginPanel({ next }: { next: string }) {
  const router = useRouter();
  const [st, setSt] = useState<State>({ s: "loading" });

  const start = useCallback(async () => {
    setSt({ s: "loading" });
    try {
      const r = await fetch("/api/auth/start", { method: "POST" });
      const j = await r.json();
      setSt(r.ok ? { s: "ready", code: j.code, link: j.link } : { s: "error", msg: j.error ?? "Có lỗi, thử lại sau." });
    } catch {
      setSt({ s: "error", msg: "Không kết nối được máy chủ." });
    }
  }, []);

  useEffect(() => { start(); }, [start]);

  useEffect(() => {
    if (st.s !== "ready") return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      const j = await fetch("/api/auth/poll").then((r) => r.json()).catch(() => null);
      if (j?.status === "ok") {
        setSt({ s: "done" });
        router.replace(next);
        router.refresh();
      } else if (j?.status === "expired") setSt({ s: "expired" });
    }, 2000);
    return () => clearInterval(t);
  }, [st.s, next, router]);

  if (st.s === "loading") return <p className="text-sm text-mute">Đang chuẩn bị…</p>;
  if (st.s === "done") return <p className="text-sm text-up">Đã đăng nhập, đang chuyển trang…</p>;
  if (st.s === "error") return <p className="text-sm text-down">{st.msg}</p>;
  if (st.s === "expired")
    return (
      <div className="space-y-3">
        <p className="text-sm text-mute">Liên kết đăng nhập đã hết hạn.</p>
        <button onClick={start} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-panel-2">Tạo liên kết mới</button>
      </div>
    );

  return (
    <div className="space-y-5">
      <ol className="space-y-2 text-sm text-mute">
        <li><b className="text-ink">1.</b> Bấm nút bên dưới để mở bot VN Stock Lens trên Telegram, rồi bấm <b className="text-ink">Start / Bắt đầu</b>.</li>
        <li><b className="text-ink">2.</b> Kiểm tra bot hiện đúng mã xác nhận này, rồi bấm <b className="text-ink">Xác nhận đăng nhập</b>.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-5">
        <a href={st.link} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-lg bg-[#229ED9] px-4 py-2.5 text-sm font-medium text-white hover:brightness-110">
          <TelegramIcon /> Mở Telegram để đăng nhập
        </a>
        <div>
          <div className="text-[11px] text-mute">Mã xác nhận</div>
          <div className="num text-2xl font-semibold tracking-[0.3em]">{st.code}</div>
        </div>
      </div>
      <p className="flex items-center gap-2 text-xs text-mute">
        <span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> Đang chờ xác nhận từ Telegram… (liên kết hết hạn sau 10 phút)
      </p>
    </div>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2l-11 6.9L1.8 11.7c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3z" />
    </svg>
  );
}

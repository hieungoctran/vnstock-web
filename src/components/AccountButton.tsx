// Header: "Đăng nhập", or the signed-in user's watchlist link.
import Link from "next/link";
import { currentUser } from "@/lib/auth";

export default async function AccountButton() {
  const u = await currentUser();
  if (!u)
    return (
      <Link href="/dang-nhap" className="whitespace-nowrap rounded-lg border border-line/70 bg-panel/60 px-3 py-1.5 text-sm text-mute hover:bg-panel-2 hover:text-ink">
        Đăng nhập
      </Link>
    );
  return (
    <Link href="/theo-doi" title={u.name}
      className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm text-accent hover:bg-accent/20">
      <span aria-hidden>★</span> Theo dõi
      <span className="grid h-5 w-5 place-items-center rounded-full bg-accent/25 text-[11px] font-semibold uppercase">{u.name.slice(0, 1)}</span>
    </Link>
  );
}

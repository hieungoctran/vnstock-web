import { redirect } from "next/navigation";
import LoginPanel from "@/components/LoginPanel";
import { Panel } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { FREE_WATCHLIST } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đăng nhập — VN Stock Lens" };

/** Only same-site paths, so the redirect cannot leave the site. */
const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/theo-doi");

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Panel title="Đăng nhập bằng Telegram">
        <LoginPanel next={next} />
      </Panel>
      <div className="rounded-xl border border-line bg-panel/50 p-4 text-xs leading-relaxed text-mute">
        <b className="text-ink">Vì sao là Telegram?</b> Không cần mật khẩu hay email. Bot dùng để đăng nhập cũng là nơi gửi cảnh báo:
        sau mỗi phiên, bot nhắn cho bạn khi một mã bạn theo dõi vào vùng đáy / đỉnh hoặc đổi tín hiệu ngắn hạn, dài hạn.
        Gói miễn phí theo dõi tối đa {FREE_WATCHLIST} mã. Trang web chỉ lưu tên và tên người dùng Telegram của bạn.
      </div>
    </div>
  );
}

import { redirect } from "next/navigation";
import { Panel } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { googleEnabled, safeNext } from "@/lib/google";
import { FREE_WATCHLIST } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đăng nhập — VN Stock Lens" };

const ERRORS: Record<string, string> = {
  config: "Đăng nhập bằng Google chưa được cấu hình trên máy chủ.",
  denied: "Bạn đã huỷ đăng nhập.",
  state: "Phiên đăng nhập đã hết hạn, vui lòng thử lại.",
  google: "Không xác thực được với Google, vui lòng thử lại.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await currentUser()) redirect(next);
  const error = sp.error ? ERRORS[sp.error] ?? ERRORS.google : !googleEnabled() ? ERRORS.config : null;

  return (
    <div className="mx-auto max-w-md space-y-5 pt-4">
      <Panel title="Đăng nhập">
        <p className="mb-5 text-sm text-mute">
          Đăng nhập để lưu danh sách cổ phiếu theo dõi và nhận cảnh báo qua email khi chúng vào vùng đáy / đỉnh hoặc đổi tín hiệu.
        </p>
        {error && <p className="mb-4 rounded-lg border border-down/30 bg-down/10 px-3 py-2 text-sm text-down">{error}</p>}
        {/* a full page load: the route redirects to Google */}
        <a href={`/api/auth/google?next=${encodeURIComponent(next)}`}
          className="flex w-full items-center justify-center gap-3 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] hover:bg-white/90">
          <GoogleIcon /> Tiếp tục với Google
        </a>
      </Panel>
      <p className="px-1 text-xs leading-relaxed text-mute">
        Trang web chỉ lưu tên và địa chỉ email Google của bạn, không đọc hộp thư hay dữ liệu nào khác.
        Gói miễn phí theo dõi tối đa {FREE_WATCHLIST} mã.
      </p>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

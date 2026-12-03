import { canScan } from "@/lib/access";
import { runScan, scanStatus, type ScanSet } from "@/lib/scan";

export const dynamic = "force-dynamic";

export async function GET() {
  // volume: where Railway mounted persistent storage (null = none, so scores are lost on each deploy)
  return Response.json({ ...scanStatus(), volume: process.env.RAILWAY_VOLUME_MOUNT_PATH ?? null });
}

export async function POST(req: Request) {
  if (!canScan(req.headers)) return Response.json({ error: "Chỉ quét được từ máy chủ" }, { status: 403 });
  const { set = "VN30" } = (await req.json().catch(() => ({}))) as { set?: ScanSet };
  if (!["VN30", "HOSE", "ALL"].includes(set)) return Response.json({ error: "set không hợp lệ" }, { status: 400 });
  if (!scanStatus().running) runScan(set, (s) => console.log("[scan]", s)).catch((e) => console.error("[scan]", e));
  return Response.json(scanStatus(), { status: 202 });
}

import Screener from "@/components/Screener";

export const metadata = { title: "Bộ lọc cổ phiếu Mỹ" };

export default function UsScreenerPage() {
  return <Screener market="us" />;
}

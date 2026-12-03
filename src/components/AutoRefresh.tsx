"use client";
// Re-render the server page every `seconds` while the market is open and the tab is visible.
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { marketOpenNow } from "@/lib/market";

export default function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (marketOpenNow() && document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

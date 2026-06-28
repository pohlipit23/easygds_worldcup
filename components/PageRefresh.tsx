"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const DEFAULT_MS = 3 * 60 * 1000;

/** Re-fetch server components so live scores and bracket slots stay current. */
export function PageRefresh({ intervalMs = DEFAULT_MS }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => router.refresh();

    const timer = setInterval(refresh, intervalMs);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [router, intervalMs]);

  return null;
}

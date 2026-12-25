"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackProductEvent } from "@/lib/product-events";

/**
 * Records first-party page_view / page_exit events with time on page.
 * An exit fires on route change and, best-effort, when the tab is hidden
 * or closed (fetch keepalive via the analytics beacon).
 */
export function ProductAnalyticsTracker() {
  const pathname = usePathname();
  const currentRef = useRef<{
    path: string;
    startedAt: number;
    exited: boolean;
  } | null>(null);

  useEffect(() => {
    if (!pathname) return;

    const previous = currentRef.current;
    if (previous && previous.path !== pathname && !previous.exited) {
      previous.exited = true;
      trackProductEvent("page_exit", {
        path: previous.path,
        duration_seconds: (Date.now() - previous.startedAt) / 1000,
      });
    }

    if (previous?.path === pathname && !previous.exited) return;

    currentRef.current = { path: pathname, startedAt: Date.now(), exited: false };
    trackProductEvent("page_view", { path: pathname });
  }, [pathname]);

  useEffect(() => {
    function fireExit() {
      const current = currentRef.current;
      if (!current || current.exited) return;
      current.exited = true;
      trackProductEvent("page_exit", {
        path: current.path,
        duration_seconds: (Date.now() - current.startedAt) / 1000,
      });
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") fireExit();
    }

    window.addEventListener("pagehide", fireExit);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", fireExit);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}

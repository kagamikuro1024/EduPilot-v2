"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { stashFromLocation } from "./stash";

function syncRouter(route: string) {
  queueMicrotask(() => {
    const { pathname, search, href } = location;
    if (pathname + search === route) history.replaceState(null, "", href);
  });
}

/** Chạy TRƯỚC `AuthGate` (đứng trước nó trong layout): cất token rồi xoá fragment. */
export function StashGate() {
  const initialRoute = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    initialRoute.current ??= stashFromLocation();
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      const route = stashFromLocation();
      if (route) syncRouter(route);
    };
    // popstate xử lý ngay mục QR, trước khi router hoặc một hash khác đọc URL; hashchange là đường dự phòng.
    window.addEventListener("popstate", stashFromLocation);
    window.addEventListener("hashchange", stashFromLocation);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("popstate", stashFromLocation);
      window.removeEventListener("hashchange", stashFromLocation);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  useEffect(() => {
    const route = initialRoute.current;
    if (!route) return;
    initialRoute.current = undefined;
    // Đợi cả effect App Router gắn patch, rồi đồng bộ URL đã sạch với URL nội bộ của Next.
    syncRouter(route);
  }, []);
  return null;
}

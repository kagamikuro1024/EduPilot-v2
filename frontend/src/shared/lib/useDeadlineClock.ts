"use client";

import { useEffect, useState } from "react";

/** Làm mới sau mốc gần nhất và khi quay lại tab; không tải lại danh sách. */
export function useDeadlineClock(lastInstants: Iterable<number>) {
  const [now, setNow] = useState(Date.now);
  let next = Infinity;
  for (const t of lastInstants) if (t >= now && t < next) next = t;
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(2_147_483_647, next - Date.now() + 1)));
    return () => window.clearTimeout(timer);
  }, [next, now]);
  useEffect(() => {
    const visible = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, []);
  return now;
}

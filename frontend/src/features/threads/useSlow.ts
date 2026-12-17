"use client";

import { useEffect, useState } from "react";

/** true khi `on` kéo dài quá `ms` (chỉ báo chờ chỉ hiện khi kiểm duyệt chậm; US-DM-03 AC6). */
export function useSlow(on: boolean, ms: number) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => setSlow(true), ms);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [on, ms]);
  return on && slow;
}

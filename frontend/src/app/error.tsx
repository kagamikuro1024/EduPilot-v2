"use client";

import { usePathname } from "next/navigation";
import { startTransition, useEffect } from "react";
import { Button, ButtonLink, Page, PageHeader, Toolbar } from "@/shared/ui";

// React có thể gắn lại boundary khi reset thất bại; BFCache cũng giữ cùng lượt.
let attempted: { pathname: string; key: string; owner: symbol } | undefined;

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    let generation = 0;
    const owner = Symbol();
    let visit = attempted?.pathname === pathname ? attempted : undefined;
    if (visit) visit.owner = owner;
    const clear = () => {
      if (visit?.owner !== owner) return;
      try { sessionStorage.removeItem(visit.key); } catch { /* sessionStorage có thể bị chặn */ }
    };
    const heal = async () => {
      if (visit) return;
      const attempt = ++generation;
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pathname));
        if (attempt !== generation || location.pathname !== pathname) return;
        const key = `ep:auto-heal:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
        const spent = sessionStorage.getItem(key) === "1";
        if (!spent) sessionStorage.setItem(key, "1");
        attempted = visit = { pathname, key, owner };
        if (!spent) startTransition(reset);
      } catch {
        // Không ghi được dấu thì không tự thử, tránh lặp.
      }
    };
    const onLeave = () => { generation++; clear(); };
    const onReturn = (event: PageTransitionEvent) => { if (event.persisted) void heal(); };
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("pageshow", onReturn);
    void heal();
    return () => {
      generation++;
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("pageshow", onReturn);
      // React có thể gắn lại màn lỗi ngay khi thử lại thất bại.
      queueMicrotask(() => {
        if (visit?.owner !== owner ||
          (location.pathname === pathname && document.querySelector("[data-ep-route-error]"))) return;
        if (attempted === visit) attempted = undefined;
        clear();
      });
    };
  }, [pathname, reset]);

  return (
    <Page kind="read">
      <PageHeader title="Trang này gặp sự cố" />
      <div data-ep-route-error="">
        <Toolbar>
          <Button variant="primary" onClick={() => startTransition(reset)}>Thử lại</Button>
          <ButtonLink href="/">Về Hôm nay</ButtonLink>
        </Toolbar>
      </div>
    </Page>
  );
}

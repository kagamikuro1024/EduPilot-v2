"use client";

import { usePathname } from "next/navigation";
import { startTransition, useEffect } from "react";
import { Button, ButtonLink, Page, PageHeader, Toolbar } from "@/shared/ui";

// BFCache giữ document và lượt thử này, dù đã bỏ dấu của document khỏi sessionStorage.
let attempted: string | undefined;

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    let generation = 0;
    let key: string | undefined;
    const clear = () => {
      if (!key) return;
      try { sessionStorage.removeItem(key); } catch { /* sessionStorage có thể bị chặn */ }
    };
    const heal = async () => {
      const attempt = ++generation;
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pathname));
        if (attempt !== generation || location.pathname !== pathname) return;
        key = `ep:auto-heal:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
        if (attempted === key) return;
        const spent = sessionStorage.getItem(key) === "1";
        if (!spent) sessionStorage.setItem(key, "1");
        attempted = key;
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
        if (location.pathname === pathname && document.querySelector("[data-ep-route-error]")) return;
        if (attempted === key) attempted = undefined;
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

"use client";

import { usePathname } from "next/navigation";
import { startTransition, useEffect } from "react";
import { Button, ButtonLink, Page, PageHeader, Toolbar } from "@/shared/ui";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    const key = `ep:auto-heal:${pathname}`;
    try {
      if (sessionStorage.getItem(key) !== "1") {
        sessionStorage.setItem(key, "1");
        startTransition(reset);
      }
    } catch {
      // Không ghi được dấu thì không tự thử, tránh lặp.
    }
    return () => {
      // Chờ commit: React có thể gắn lại màn lỗi ngay khi thử lại thất bại.
      queueMicrotask(() => {
        if (location.pathname === pathname &&
          document.querySelector(`[data-ep-route-error="${CSS.escape(pathname)}"]`)) return;
        try { sessionStorage.removeItem(key); } catch { /* sessionStorage có thể bị chặn */ }
      });
    };
  }, [pathname, reset]);

  return (
    <Page kind="read">
      <PageHeader title="Trang này gặp sự cố" />
      <div data-ep-route-error={pathname}>
        <Toolbar>
          <Button variant="primary" onClick={() => startTransition(reset)}>Thử lại</Button>
          <ButtonLink href="/">Về Hôm nay</ButtonLink>
        </Toolbar>
      </div>
    </Page>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { startTransition, useEffect } from "react";
import { armRouteRecovery } from "@/shared/shell/RouteRecovery";
import { Button, ButtonLink, Page, PageHeader, Toolbar } from "@/shared/ui";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  useEffect(() => armRouteRecovery(pathname, reset), [pathname, reset]);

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

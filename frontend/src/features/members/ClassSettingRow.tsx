import type { ComponentProps, ReactNode } from "react";
import { SettingRow } from "@/shared/ui";
import type { SettingMeta } from "./settingsQueue";

export function ClassSettingRow({ meta, retry, details, ...props }: Omit<ComponentProps<typeof SettingRow>, "status" | "onRetry" | "message" | "details"> & {
  meta?: SettingMeta;
  retry?: () => void;
  details?: ReactNode;
}) {
  const status: "saving" | "saved" | undefined = meta?.phase === "pending" || meta?.phase === "saving" ? "saving" : meta?.phase === "saved" ? "saved" : undefined;
  const error = meta?.phase === "error" || meta?.phase === "reload";
  const state = error && retry ? { status: "error" as const, onRetry: retry } : { status };
  return <SettingRow {...props} {...state} message={meta?.message} details={details} />;
}

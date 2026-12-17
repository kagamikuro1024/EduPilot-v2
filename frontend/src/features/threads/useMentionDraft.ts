"use client";

import { useCallback, useMemo } from "react";
import { useAutosaveDraft } from "@/shared/data";
import { decodeDraft, encodeDraft, type Draft } from "./threadsText";

/** Nháp có tag: lưu cả chữ lẫn tag qua `useAutosaveDraft` (SRS FEAT-thread-discussion §7.3); nháp cũ dạng chữ thô vẫn mở được. */
export function useMentionDraft(key: string, userId?: string) {
  const raw = useAutosaveDraft(key, { userId });
  const draft = useMemo(() => decodeDraft(raw.value), [raw.value]);
  const { setValue } = raw;
  const setDraft = useCallback((d: Draft) => setValue(encodeDraft(d)), [setValue]);
  return { draft, setDraft, clear: raw.clear, status: raw.status };
}

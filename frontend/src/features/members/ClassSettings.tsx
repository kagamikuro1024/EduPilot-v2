"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { guardAppNavigation } from "@/shared/lib/appNavigation";
import { Button, ConfirmIrreversible, EmptyState, Page, PageHeader, PageState, Panel, Section, Skeleton } from "@/shared/ui";
import s from "./ClassSettings.module.css";
import { classKey, useClassCourse, type JoinInfo } from "./classApi";
import { AttendanceSection, GEO_FIELD, RADIUS_FIELD, samePosition } from "./AttendanceSection";
import { GuidanceFlagsSection } from "./GuidanceFlagsSection";
import { RiskSection } from "./RiskSection";
import { StudyTimeSetting } from "./StudyTimeSetting";
import { ThresholdSection } from "./ThresholdSection";
import { JoinSettingsRows } from "./JoinSettingsRows";
import type { CourseDetail, CoursePatch, JoinPatch } from "./courseSettings";
import { createSettingsWrites, useSettingsQueue } from "./settingsQueue";


/** Mã tham gia và cài đặt tham gia của lớp. Giảng viên sửa; TA chỉ xem (không thấy nút tạo lại mã). */
export function ClassSettings() {
  const cc = useClassCourse();
  if (cc.state === "loading") return <Page kind="read"><PageHeader title="Mã và cài đặt tham gia" /><Panel><Skeleton lines={4} /></Panel></Page>;
  if (cc.state === "none") {
    return (
      <Page kind="read">
        <PageHeader title="Mã và cài đặt tham gia" />
        <Panel><EmptyState title="Chưa chọn lớp" /></Panel>
      </Page>
    );
  }
  return <Settings key={cc.course.id} courseId={cc.course.id} code={cc.course.class_code} canManage={cc.canManage} />;
}

function Settings({ courseId, code, canManage }: { courseId: string; code: string; canManage: boolean }) {
  const qc = useQueryClient();
  const base = `/courses/${courseId}`;
  const key = classKey(courseId, "join-code");
  const courseKey = classKey(courseId, "settings");
  const q = useQuery({ queryKey: key, staleTime: 0, queryFn: async ({ signal }) => (await apiClient.get<JoinInfo>(`${base}/join-code`, { signal })).data });
  const course = useQuery({ queryKey: courseKey, staleTime: 0, queryFn: async ({ signal }) => (await apiClient.get<CourseDetail>(base, { signal })).data });
  const [writes] = useState(createSettingsWrites);
  const [join, joinWrites] = useSettingsQueue<JoinInfo, JoinPatch>({
    initial: q.data,
    version: (d) => d.version,
    withVersion: (d, version) => ({ ...d, version }),
    writes,
    body: ({ enabled, require_approval, expires_at, capacity, allowed_email_domain }) => ({ enabled, require_approval, expires_at, capacity, allowed_email_domain }),
    save: async (patch, old) => (await apiClient.put<JoinInfo>(`${base}/join-settings`, { ...patch, version: old.version })).data,
    reload: async () => {
      const loaded = await q.refetch();
      return loaded.isSuccess ? loaded.data : undefined;
    },
    onSaved: (data) => qc.setQueryData(key, data),
    conflict: (error) => error.conflict?.current as JoinInfo | undefined,
  });
  const [settings, settingWrites] = useSettingsQueue<CourseDetail, CoursePatch>({
    initial: course.data,
    version: (d) => d.settings?.version ?? 0,
    withVersion: (d, version) => ({ ...d, settings: { ...d.settings, version } }),
    writes,
    body: () => ({}),
    save: async (patch, old) => {
      const { data } = await apiClient.put<CourseDetail>(`${base}/settings`, { ...patch, version: old.settings?.version });
      return { ...old, ...data };
    },
    reload: async () => {
      const loaded = await course.refetch();
      return loaded.isSuccess ? loaded.data : undefined;
    },
    onSaved: (data) => qc.setQueryData(courseKey, data),
    fields: (d) => ({ ...d.settings, attendance: d.attendance, allow_study_time_opt_out: d.allow_study_time_opt_out }),
    dependsOn: (field) => field === RADIUS_FIELD ? GEO_FIELD : undefined,
    blocked: (field, d, before) => field === RADIUS_FIELD && !samePosition(d.attendance?.geofence, before?.attendance?.geofence)
      ? "Chọn vị trí trước khi lưu bán kính."
      : undefined,
  });
  const info = join.server ?? q.data;
  useEffect(() => {
    const dirty = () => joinWrites.dirty() || settingWrites.dirty();
    const unguard = guardAppNavigation(() => {
      if (!dirty()) return true;
      const joinRev = joinWrites.revision();
      const settingsRev = settingWrites.revision();
      return Promise.all([joinWrites.flush(), settingWrites.flush()]).then(([joinOK, settingsOK]) =>
        joinOK && settingsOK && !dirty() && joinRev === joinWrites.revision() && settingsRev === settingWrites.revision(),
      );
    });
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty()) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      unguard();
      window.removeEventListener("beforeunload", unload);
    };
  }, [joinWrites, settingWrites]);

  const [copied, setCopied] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [regen, setRegen] = useState<{ loading: boolean; error?: string }>({ loading: false });

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  }

  async function regenerate() {
    setRegen({ loading: true });
    try {
      if (!await joinWrites.flush()) {
        setRegen({ loading: false });
        setConfirm(false);
        return;
      }
      await writes.run(async () => {
        const before = joinWrites.get().server;
        const { data } = await apiClient.post<Pick<JoinInfo, "join_code" | "join_url" | "version">>(`${base}/join-code/regenerate`);
        if (before && data.version === before.version + 1) {
          const saved = { ...before, ...data };
          joinWrites.advance(before.version, data.version, saved);
          qc.setQueryData(key, saved);
          writes.advance(before.version, data.version);
        }
      });
      setRegen({ loading: false });
      setConfirm(false);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      setRegen({ loading: false, error: e instanceof ApiError ? e.userMessage : "Chưa tạo lại được. Hãy thử lại." });
    }
  }

  return (
    <Page kind="read">
      <PageHeader title="Mã và cài đặt tham gia" secondary={[{ label: "Thành viên lớp", href: "/class/members" }]} />
      <PageState query={{ isPending: q.isPending, isError: q.isError, error: q.error, data: q.data, refetch: q.refetch }} showTechnical>
        {info && (
          <>
            <Section title="Mã tham gia">
              <div className={s.codeRow}>
                <p className={s.code} data-part="join-code">{info.join_code}</p>
                <div className={s.actions}>
                  <Button onClick={() => void copy(info.join_code, "code")}>Sao chép mã</Button>
                  <Button onClick={() => void copy(info.join_url, "url")}>Sao chép liên kết</Button>
                  {canManage && <Button variant="text" onClick={() => { setRegen({ loading: false }); setConfirm(true); }}>Tạo lại mã</Button>}
                </div>
                {copied && <p className={s.readonly} role="status">Đã sao chép</p>}
                <p className={s.readonly}>{info.active_students} sinh viên đang học{info.pending > 0 ? ` · ${info.pending} chờ duyệt` : ""}.</p>
              </div>
            </Section>
            <Section title="Cài đặt tham gia">
              <JoinSettingsRows editor={join} canManage={canManage} />
            </Section>
            <ThresholdSection editor={settings} canManage={canManage} />
            <RiskSection editor={settings} canManage={canManage} />
            <AttendanceSection editor={settings} canManage={canManage} />
            <StudyTimeSetting editor={settings} canManage={canManage} />
            <GuidanceFlagsSection courseId={courseId} canManage={canManage} />
            {canManage && <ShareSection courseId={courseId} />}
          </>
        )}
      </PageState>

      <ConfirmIrreversible
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => void regenerate()}
        title={`Tạo lại mã cho lớp ${code}?`}
        consequence={`Mã cũ sẽ ngừng hoạt động ngay. ${info?.active_students ?? 0} sinh viên đang ở trong lớp không bị ảnh hưởng.`}
        confirmLabel="Tạo lại mã"
        loading={regen.loading}
        error={regen.error}
      />
    </Page>
  );
}

type ShareSource = { id: string; class_code: string; name: string; semester: string; documents: number };

/** "Dùng lại nội dung từ lớp khác": chỉ hiện khi có lớp cùng học phần mà giảng viên cũng dạy. Mỗi nguồn một nút phụ; kết quả hiện tại chỗ. */
function ShareSection({ courseId }: { courseId: string }) {
  const sources = useQuery({
    queryKey: classKey(courseId, "share-sources"),
    queryFn: async ({ signal }) => (await apiClient.get<{ items: ShareSource[] }>(`/courses/${courseId}/share-sources`, { signal })).data.items });
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});

  async function share(src: ShareSource) {
    setBusy(src.id);
    try {
      const r = await apiClient.post<{ shared: { documents: number } }>(`/courses/${courseId}/share-from`, { source_course_id: src.id, what: ["documents"] });
      const n = r.data.shared.documents;
      setResults((m) => ({ ...m, [src.id]: n > 0 ? `Đã dùng lại ${n} tài liệu từ lớp ${src.class_code}.` : `Lớp ${src.class_code} chưa có tài liệu để dùng lại.` }));
    } catch (e) {
      setResults((m) => ({ ...m, [src.id]: e instanceof ApiError ? e.userMessage : "Chưa dùng lại được. Hãy thử lại." }));
    } finally {
      setBusy(null);
    }
  }

  if (!sources.data || sources.data.length === 0) return null;
  return (
    <Section title="Dùng lại nội dung từ lớp khác">
      <ul className={s.sources}>
        {sources.data.map((src) => (
          <li key={src.id} className={s.source}>
            <span>
              <b>Lớp {src.class_code}</b> · {src.name} · {src.semester} · {src.documents} tài liệu
            </span>
            <Button size="sm" onClick={() => void share(src)} disabled={busy === src.id}>Dùng lại tài liệu</Button>
            {results[src.id] && <span className={s.readonly} role="status">{results[src.id]}</span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "@/shared/data";
import { useSession } from "@/shared/session/session";
import { whoCanOpen } from "@/shared/shell/nav";
import { Button, ButtonLink, InlineNotice, Skeleton } from "@/shared/ui";
import { useCheckinActions } from "../checkinApi";
import { useAttendanceWriter } from "../useAttendanceWriter";
import { Qr } from "./Qr";
import { useDisplay } from "./useDisplay";
import s from "./AttendanceDisplay.module.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mmss = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
/** `ABC123` → `ABC 123` (DESIGN §14.8.1). */
const grouped = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

/** Màn chiếu điểm danh (DESIGN §14.8.1): ngoài khung ứng dụng; chỉ giảng viên / TA; sinh viên và quản trị viên không gây yêu cầu `/api/v1` nào. */
export function AttendanceDisplay() {
  // Lớp lấy từ URL, KHÔNG từ lớp đang chọn của tab (màn chiếu mở ở máy khác / tab khác không được hiện QR của lớp khác). Phiên giữ nguyên `?course=` ở route này.
  const { role, realCourses, realPending, identity } = useSession();
  const params = useSearchParams();
  const course = params.get("course") ?? "";
  const session = params.get("session") ?? "";
  if (role !== "teacher" && role !== "ta") {
    return (
      <main className={s.blocked} id="main">
        <h1>Bạn không có quyền xem màn này</h1>
        <p>{whoCanOpen("/attendance/display")}</p>
        <ButtonLink href="/" variant="primary">Về Hôm nay</ButtonLink>
      </main>
    );
  }
  if (realPending) return null;
  if (!UUID.test(course) || !UUID.test(session)) {
    return (
      <main className={s.blocked} id="main">
        <h1>Màn chiếu điểm danh</h1>
        <ButtonLink href="/attendance" variant="primary">Về Điểm danh</ButtonLink>
      </main>
    );
  }
  if (!identity || !realCourses?.some((c) => c.id === course && c.role_in_course !== "STUDENT")) {
    return (
      <main className={s.blocked} id="main">
        <h1>Lớp này không có trong tài khoản của bạn</h1>
        <ButtonLink href="/attendance" variant="primary">Về Điểm danh</ButtonLink>
      </main>
    );
  }
  return <Live key={`${identity.sub}:${course}:${session}`} course={course} session={session} uid={identity.sub} />;
}

function Live({ course, session, uid }: { course: string; session: string; uid: string }) {
  const router = useRouter();
  const d = useDisplay(course, session);
  const grant = useAttendanceWriter(uid, course, session);
  const writer = grant?.ready?.writer;
  const actions = useCheckinActions(course, session, writer);
  const back = `/attendance?course=${course}&session=${session}`;
  const [closeError, setCloseError] = useState<string | null>(null);

  const exit = () => router.push(back);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && router.push(back);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, back]);

  // giữ màn sáng khi cửa sổ đang mở (API gốc; lỗi bỏ qua)
  const live = d.state.kind === "live";
  useEffect(() => {
    if (!live) return;
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((l) => (lock = l), () => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, [live]);

  async function close() {
    if (d.state.kind !== "live" || !writer?.valid()) return;
    setCloseError(null);
    try {
      const r = await actions.close.run(d.state.window.id);
      if (writer.valid()) d.markClosed(r.data.window.checked_in);
    } catch (e) {
      if (writer.valid()) setCloseError(e instanceof ApiError ? e.userMessage : "Chưa đóng được. Thử lại.");
    }
  }

  const st = d.state;
  const left = st.kind === "live" ? Date.parse(st.display.closes_at) - d.serverNow() : 0;
  const count = st.kind === "live" ? st.display.checked_in : st.kind === "closed" ? st.count : 0;
  const headcount = st.kind === "live" ? st.display.headcount : st.kind === "closed" ? st.headcount : null;
  const round = st.kind === "live" ? st.display.round : st.kind === "closed" ? st.round : 1;

  return (
    <main className={s.root} id="main" data-part="display" data-state={st.kind}>
      <h1 className="ep-sr-only">Màn chiếu điểm danh</h1>
      <div className={s.left}>
      <section className={s.qrBox} aria-label="Mã QR">
        {st.kind === "loading" && <Skeleton className={s.skeleton} />}
        {st.kind === "error" && (
          <div className={s.centered}>
            <InlineNotice tone="danger" action={<Button onClick={() => void d.retry()}>Thử lại</Button>}>Không tải được mã</InlineNotice>
          </div>
        )}
        {st.kind === "live" && !st.stale && <Qr text={st.display.qr_url} label="Mã QR điểm danh" />}
        {st.kind === "live" && st.stale && <div className={`${s.centered} ${s.warn}`} data-part="offline">Mất kết nối</div>}
        {(st.kind === "closed" || st.kind === "none") && <div className={`${s.centered} ${s.countSize}`} data-part="closed">{st.kind === "none" ? "Chưa mở" : "Đã đóng"}</div>}
      </section>
      {st.kind === "live" && !st.stale && (
        <div className={s.codeBox}>
          <p className={s.meta}>Mã điểm danh</p>
          <p className={s.code} data-part="short-code" aria-label={`Mã ngắn ${st.display.short_code.split("").join(" ")}`}>{grouped(st.display.short_code)}</p>
        </div>
      )}
      </div>
      <section className={s.side}>
        <p className={s.count} data-part="count">
          {count}
          {headcount != null && <span className={s.of}> / {headcount}</span>}
        </p>
        {st.kind === "live" && (
          <p className={s.meta} data-part="countdown">
            còn {mmss(left)}
            {round >= 2 ? ` · Vòng ${round}` : ""}
          </p>
        )}
        {st.kind === "closed" && round >= 2 && <p className={s.meta}>Vòng {round}</p>}
        {closeError && <p className={s.metaWarn} role="alert">{closeError}</p>}
        {grant?.retry && <InlineNotice tone="danger" action={<Button onClick={grant.retry}>Thử lại</Button>}>Chưa mở được quyền ghi</InlineNotice>}
        <div className={s.actions}>
          {st.kind === "live" && <Button onClick={() => void close()} disabled={!writer || actions.close.pending}>Đóng điểm danh</Button>}
          <Button variant="ghost" onClick={exit}>Thoát</Button>
        </div>
      </section>
    </main>
  );
}

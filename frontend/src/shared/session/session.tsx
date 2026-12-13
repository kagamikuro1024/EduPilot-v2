"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { COURSES, COURSE_1, STAFF, STUDENTS, type Course, type Person, type Role } from "@/mock/core";
import { isSeedAccount, mockStudentFor } from "@/mock/identity";
import { KEYS, MEMBERS_SEED, type MembersState } from "@/mock/state";
import { tokenStore } from "@/shared/data/tokenStore";
import { useDemoSlice } from "@/shared/state/demo";
import { useAuth } from "./AuthProvider";
import { ALL_COURSES } from "./cookies";
import { checkToken, type Claims } from "./jwt";
import { clearStoredCourse, mockCourseFor, readStoredCourse, useFirstCourseWithData, useMyCourses, writeStoredCourse, type RealCourse } from "./myCourses";

type Session = {
  role: Role;
  user: Person;
  /** mã sinh viên trong mock (sv-1…) khi role = student, ngược lại undefined */
  studentId?: string;
  /** lớp đang chọn; khi `isAll` là lớp đầu tiên (các màn không gộp được dùng nó) */
  course: Course;
  /** các lớp người này có (SV: theo thành viên thật, kể cả vừa được duyệt) */
  courses: Course[];
  /** GV chọn "Tất cả lớp của tôi" */
  isAll: boolean;
  /** false với SV chưa vào lớp nào (D) */
  hasCourse: boolean;
  /** lớp THẬT (`GET /me/courses`, chỉ ACTIVE) của phiên `jwt`; null khi phiên mô phỏng hoặc chưa tải được */
  realCourses: RealCourse[] | null;
  /** phiên thật đang tải `GET /me/courses` (chưa lỗi): màn có hai bản (thật / mô phỏng) chưa dựng bản nào — không nháy dữ liệu mô phỏng, không nạp cả hai bản (ngân sách JS mỗi route). Lỗi tải → false, xem `coursesError` */
  realPending: boolean;
  /** lỗi của `GET /me/courses` khi chưa có dữ liệu nào; `reloadCourses` = «Thử lại» */
  coursesError: unknown;
  reloadCourses: () => void;
  /** id lớp thật đang chọn, hoặc "all"; null khi `realCourses` là null */
  realCourseId: string | null;
  setCourse: (id: string) => void;
  /** claim của phiên `jwt` (sub, email, role) — chỉ giải mã, không xác minh */
  identity: Claims | null;
  /** đăng xuất thiết bị này rồi về /login */
  logout: () => void;
};

const SessionContext = createContext<Session | null>(null);

function studentCourseIds(studentId: string, members: MembersState): string[] {
  const base = STUDENTS.find((s) => s.id === studentId)?.courseIds ?? [];
  const extra = Object.entries(members.joined)
    .filter(([, ids]) => ids.includes(studentId))
    .map(([courseId]) => courseId);
  return [...new Set([...base, ...extra])];
}

export function SessionProvider({
  fullName,
  children,
}: {
  /** họ tên thật từ phiên đăng nhập (dùng cho người không có trong bảng ánh xạ mock) */
  fullName?: string;
  children: React.ReactNode;
}) {
  const auth = useAuth();
  const [members] = useDemoSlice<MembersState>(KEYS.members, MEMBERS_SEED);
  const token = useSyncExternalStore(tokenStore.subscribe, tokenStore.get, () => null);
  const identity = useMemo(() => {
    const c = token ? checkToken(token) : null;
    return c?.ok ? c.claims : null;
  }, [token]);
  const [pickedCourseId, setJwtCourseId] = useState<string | null>(null); // id lớp thật hoặc "all"; null = chưa chọn trong phiên này → localStorage, rồi lớp đầu
  const wantedCourse = useSearchParams().get("course"); // ?course= thắng ngay lần vẽ đầu (QC L2.10); useCourseDeepLink ghi nhớ rồi bỏ tham số sau
  const mine = useMyCourses(!!identity);
  const reload = mine.refetch;
  const real = useMemo(() => (identity && mine.data ? mine.data.filter((c) => c.enrollment_status === "ACTIVE") : null), [identity, mine.data]);
  // lớp ARCHIVED còn trong danh sách nhưng không được nhớ / làm lớp mặc định (US-UX91-06 AC3, P-91-9)
  const live = useMemo(() => (real ? real.filter((c) => c.status === "ACTIVE") : null), [real]);

  // lần đầu (chưa nhớ lớp, hoặc lớp đã nhớ không còn) với nhân sự ≥ 2 lớp: chọn lớp đầu tiên có dữ liệu (US-UX91-06). Chỉ tính ở trang chủ: màn khác (kể cả màn bị chặn quyền) không gọi thêm API
  const pathname = usePathname();
  const needFirst = pathname === "/" && !!identity && !!live && live.length > 1 && (identity.role === "teacher" || identity.role === "ta") && pickedCourseId === null && readStoredCourse() !== ALL_COURSES && !live.some((c) => c.id === readStoredCourse());
  const first = useFirstCourseWithData(needFirst, live);
  const firstId = needFirst ? (first.data ?? null) : null;

  const setCourse = useCallback((id: string) => {
    setJwtCourseId(id);
    if (id === ALL_COURSES || live?.some((c) => c.id === id)) writeStoredCourse(id);
  }, [live]);

  const logout = useCallback(() => {
    void auth.logout();
  }, [auth]);

  const value = useMemo<Session>(() => {
    // phiên jwt: vai từ claim, người mock theo email đã xác minh (mock/identity.ts; email lạ → sv-2 / người mock cùng vai) và lớp mock đầu;
    // không còn phiên mô phỏng bằng cookie (US-P2-12 AC10). Họ tên thật chỉ thay cho người không có trong bảng ánh xạ.
    const role: Role = identity?.role ?? "student";
    const personId = mockStudentFor(identity?.email ?? "");
    const student = STUDENTS.find((s) => s.id === personId) ?? STUDENTS[1];
    const named = identity && fullName && !isSeedAccount(identity.email) ? fullName : undefined;
    const user: Person =
      role === "student"
        ? { id: student.id, name: named ?? student.name, email: identity?.email || student.email }
        : { ...STAFF[role], name: named ?? STAFF[role].name, email: identity?.email || STAFF[role].email };
    let courses: Course[];
    let course: Course;
    let isAll: boolean;
    let realCourseId: string | null = null;
    const unknown = !!identity && !real && role !== "admin"; // đang tải / lỗi: chưa biết có lớp nào, không mượn lớp mô phỏng
    if (identity && real && role !== "admin") {
      const stored = readStoredCourse(); // chỉ chạy ở client sau khi có phiên thật (identity ≠ null)
      const jwtCourseId = pickedCourseId ?? (wantedCourse && real.some((c) => c.id === wantedCourse) ? wantedCourse : null) ?? (stored === ALL_COURSES || live?.some((c) => c.id === stored) ? stored : null);
      // Lớp THẬT quyết định ai thấy lớp nào; màn mô phỏng dùng lớp mô phỏng tương ứng theo class_code (AC13), không gọi API lớp.
      const pick = jwtCourseId === ALL_COURSES && role !== "student" && real.length > 1 ? ALL_COURSES : (real.find((c) => c.id === jwtCourseId) ?? real.find((c) => c.id === firstId) ?? real.find((c) => c.status === "ACTIVE") ?? real[0])?.id ?? null; // mặc định: lớp đang hoạt động đầu tiên, không phải lớp đã lưu trữ
      realCourseId = pick;
      courses = [...new Map(real.map(mockCourseFor).map((c) => [c.id, c])).values()];
      isAll = pick === ALL_COURSES;
      const chosen = real.find((c) => c.id === pick);
      course = chosen ? mockCourseFor(chosen) : (courses[0] ?? COURSES[0]);
    } else if (unknown) {
      courses = [];
      isAll = false;
      course = COURSES[0]; // chỉ để đủ kiểu: phiên thật không hiện `course`
    } else {
      // TA chỉ phụ trách lớp 1 (SRS 4.1); GV phụ trách cả hai; Admin thấy tất cả.
      const courseId = COURSE_1;
      const ids = role === "student" ? studentCourseIds(student.id, members) : role === "ta" ? [COURSE_1] : COURSES.map((c) => c.id);
      courses = COURSES.filter((c) => ids.includes(c.id));
      isAll = courseId === ALL_COURSES && role === "teacher";
      course = courses.find((c) => c.id === courseId) ?? courses[0] ?? COURSES[0];
    }
    return {
      role, user, studentId: role === "student" ? student.id : undefined, course, courses, isAll, hasCourse: unknown || courses.length > 0, realCourses: identity ? real : null, realPending: !!identity && role !== "admin" && (mine.isPending || (needFirst && first.isPending)), realCourseId,
      coursesError: unknown && mine.isError ? mine.error : null, reloadCourses: () => void reload(),
      setCourse, identity, logout,
    };
  }, [identity, fullName, pickedCourseId, wantedCourse, real, live, mine.isPending, mine.isError, mine.error, reload, needFirst, first.isPending, firstId, members, setCourse, logout]);

  // lớp đã nhớ không còn trong danh sách lớp của tôi (id lạ, bị xoá lớp): bỏ giá trị, dùng lớp mặc định (US-UX91-06 AC3)
  useEffect(() => {
    if (!live || mine.isPending) return;
    const stored = readStoredCourse();
    if (stored && stored !== ALL_COURSES && !live.some((c) => c.id === stored)) clearStoredCourse();
  }, [live, mine.isPending]);

  // phiên thật chưa tải xong lớp thật (đang tải / lỗi) → chưa xử lý tham số, tránh bỏ nhầm một id hợp lệ
  useCourseDeepLink(value.realCourses ? value.realCourses.map((c) => c.id) : identity && value.role !== "admin" ? null : value.courses.map((c) => c.id), setCourse);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/**
 * Liên kết sâu `?course=<id>` (SRS 4.9): lớp đó thành lớp đang chọn rồi BỎ tham số khỏi URL
 * (giữ các tham số khác, ví dụ `?tab=pending`). Id lạ hoặc ngoài quyền của vai: chỉ bỏ tham số. Ngoại lệ: `/practice/<id>` giữ tham số.
 */
function useCourseDeepLink(courseIds: string[] | null, setCourse: (id: string) => void) {
  const pathname = usePathname();
  const wanted = useSearchParams().get("course");
  const ready = courseIds !== null;
  const allowed = !!courseIds?.some((id) => id === wanted);

  useEffect(() => {
    if (!wanted || !ready) return;
    if (pathname.startsWith("/attendance/display")) return; // màn chiếu đọc `?course=` từ URL, không đổi lớp đang chọn của tab và không bị bỏ tham số
    const url = new URL(window.location.href);
    if (url.pathname !== pathname || url.searchParams.get("course") !== wanted) return;
    if (allowed) setCourse(wanted);
    if (pathname.startsWith("/practice/")) return; // lượt luyện: `?course=` ở lại URL — tải lại / quay lại vẫn biết lớp, khỏi hỏi máy chủ (DEF-R10S-20); lớp đang chọn vẫn đổi theo
    url.searchParams.delete("course");
    // Next đồng bộ useSearchParams sau replaceState. Nếu trình duyệt vừa nhảy tới neo trong lúc chờ,
    // đồng bộ lại URL mới nhất để lượt ghi của Next không xoá fragment (L44).
    const syncFragment = () => {
      const live = window.location;
      if (live.pathname === url.pathname && live.search === url.search && live.hash !== url.hash) {
        window.history.replaceState(null, "", live.href);
      }
    };
    window.addEventListener("popstate", syncFragment);
    window.history.replaceState(null, "", url);
    return () => window.removeEventListener("popstate", syncFragment);
  }, [wanted, allowed, ready, pathname, setCourse]);
}

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession cần nằm trong SessionProvider");
  return s;
}

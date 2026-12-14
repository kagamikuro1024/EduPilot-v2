"use client";

import { Check, ChevronDown, KeyRound, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeft, Search, Settings, ShieldCheck, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ROLE_LABEL, type Role } from "@/mock/core";
import { ALL_COURSES } from "@/shared/session/cookies";
import { useDemoMode } from "@/shared/session/CourseGate";
import { useSession } from "@/shared/session/session";
import { useEnsureClock, useSimNow } from "@/shared/state/clock";
import { attendanceLogoutCount } from "@/shared/lib/unsavedWork";
import { holdAppNavigation, navigateAfterSave } from "@/shared/lib/appNavigation";
import { ConfirmIrreversible, Drawer, Kbd, MenuDivider, MenuList, Page, PageHeader, Popover } from "@/shared/ui";
import { useRealNotifications } from "@/shared/session/notifications";
import { MOBILE_PRIMARY, canOpen, mockBackend, navFor, needsCourse, whoCanOpen, type NavItem } from "./nav";
import { withCourse } from "@/shared/lib/courseHref";
import { NotificationPopover } from "./NotificationPopover";
import { StudyTimeTracker } from "./TrackingNotice";
import s from "./AppShell.module.css";

/** Mốc giả lập của hai thông báo nền cho Quản trị viên (không có sự kiện nào sinh ra chúng). */
/** Tên người hiển thị: GV có học hàm ("TS. Lê Thu Hà"), TA / Admin / SV chỉ có tên. */
function displayName(role: Role, name: string, title?: string) {
  return role === "teacher" && title ? `${title} ${name}` : name;
}

// Bảng lệnh không cần cho lần vẽ đầu nên nạp lười khi mở lần đầu (ngân sách script Lighthouse 256 KB). `React.lazy` chứ không `next/dynamic`: đo trên build thật,
// `next/dynamic` kéo thêm mã nạp lười vào gói chung và làm tổng script TĂNG.
const CommandPalette = lazy(() => import("@/shared/ui/CommandPalette").then((m) => ({ default: m.CommandPalette })));

// Mã mô phỏng (nền Threads giả, badge mô phỏng ≈ 16 KB gzip) chỉ nạp ở phiên mô phỏng — phiên thật không trả giá (ngân sách script Lighthouse, TL-1).
const DemoShellExtras = lazy(() => import("./DemoShellExtras").then((m) => ({ default: m.DemoShellExtras })));

const subscribeNever = () => () => {};
// điện thoại: hẹp HOẶC xoay ngang (thấp) trên máy cảm ứng ⇒ khung dưới đáy, không thanh bên chỉ-icon (M2)
const NARROW = "(max-width: 719px), (max-height: 500px) and (pointer: coarse)";
const MID = "(max-width: 1099px)";
function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// Lựa chọn thu gọn thanh bên (chỉ ≥ 1100 px) nhớ ở `ep:ui:sidebar` = "collapsed" | "expanded" — không phải token (SRS 5.3).
const SIDEBAR_KEY = "ep:ui:sidebar";
const sidebarListeners = new Set<() => void>();
function useSidebarCollapsed(): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      sidebarListeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        sidebarListeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    () => {
      try {
        return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const set = (next: boolean) => {
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "expanded");
    } catch { /* bộ nhớ bị chặn: chỉ mất việc nhớ */ }
    sidebarListeners.forEach((f) => f());
  };
  return [v, set];
}

const MOCK_SCREENS_OFF = process.env.NEXT_PUBLIC_MOCK_SCREENS === "0";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { role, user, course, courses, isAll, hasCourse, realCourses, realPending, realCourseId, setCourse, identity, logout } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const pickCourse = (id: string) => navigateAfterSave(() => setCourse(id));
  const go = (href: string) => navigateAfterSave(() => router.push(href));
  const groups = useMemo(() => navFor(role, hasCourse), [role, hasCourse]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const [prefCollapsed, setPrefCollapsed] = useSidebarCollapsed();
  const mid = useMedia(MID);
  // 720–1099 px luôn thu gọn (72 px); ≥ 1100 px theo lựa chọn đã nhớ (216 px mặc định)
  const collapsed = mid || prefCollapsed;
  const [palette, setPalette] = useState(false);
  // mỗi lần MỞ tăng `paletteTick` để hộp thoại gốc mở lại kể cả khi sự kiện `close` của lần đóng trước chưa kịp cập nhật `palette`
  const [paletteTick, setPaletteTick] = useState(0);
  const openPalette = () => {
    setPalette(true);
    setPaletteTick((n) => n + 1);
  };
  const [more, setMore] = useState(false);
  const [askLogout, setAskLogout] = useState(0);
  // DEF-R10.8-07: dock / thanh dính đáy đặt TRÊN thanh điều hướng theo chiều cao THẬT (chữ hệ thống lớn làm thanh cao hơn 56 px).
  const navRef = useRef<HTMLElement | null>(null);
  // M21 (US-PU-04 AC1): thanh bên thu gọn — nhãn mục hiện thành chip bên phải thanh khi rê chuột / focus bàn phím.
  const sideRef = useRef<HTMLElement | null>(null);
  const [navTip, setNavTip] = useState<{ label: string; top: number } | null>(null);
  const pointTip = (target: EventTarget | null) => {
    const a = target instanceof Element ? target.closest("a[href]") : null;
    const side = sideRef.current;
    if (!collapsed || !a || !side) return setNavTip(null);
    const r = a.getBoundingClientRect();
    setNavTip({ label: a.getAttribute("aria-label") ?? "", top: r.top - side.getBoundingClientRect().top + r.height / 2 });
  };
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const apply = () => {
      const h = el.getBoundingClientRect().height;
      const root = document.documentElement.style;
      if (h > 0) root.setProperty("--ep-bottom-h", `${Math.round(h)}px`);
      else root.removeProperty("--ep-bottom-h"); // desktop (thanh ẩn): về mặc định 56 px
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty("--ep-bottom-h");
    };
  }, []); // số thay đổi chưa lưu khi bấm Đăng xuất (0 = không hỏi)

  // M17: mất mạng thì Next không lấy được dữ liệu route và tải cả trang ⇒ trình duyệt rời app sang trang lỗi (kẹt cả khi có mạng lại).
  // Link nội bộ của khung (thanh đáy, «Thêm», thanh bên) giữ trang hiện tại; dải mất mạng là phản hồi.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || e.defaultPrevented) return;
      const a = e.target.closest("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.origin !== location.origin || a.target || a.hasAttribute("download") || a.pathname + a.search === location.pathname + location.search) return;
      if (navigator.onLine) {
        if (e.button !== 0 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const href = a.pathname + a.search + a.hash;
        if (!holdAppNavigation(() => router.push(href))) return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  const mobilePrimary = flat.filter((i) => MOBILE_PRIMARY[role].includes(i.href));
  const mobileMore = flat.filter((i) => !MOBILE_PRIMARY[role].includes(i.href));
  // Phiên thật: bộ chọn liệt kê lớp THẬT (`/me/courses`); phiên mô phỏng giữ danh sách mô phỏng.
  const realPicked = realCourses?.find((c) => c.id === realCourseId);
  const courseTitle = !hasCourse ? "Chưa có lớp" : isAll ? "Tất cả lớp của tôi" : realPicked ? `${realPicked.class_code} · ${realPicked.name}` : identity ? null : `${course.code} · ${course.name}`; // null: phiên thật chưa biết lớp
  const canAll = realCourses ? role !== "student" && realCourses.length > 1 : !identity && role === "teacher";
  const personName = displayName(role, user.name, user.title);
  const scope = useMemo(() => (isAll ? courses.map((c) => c.id) : hasCourse ? [course.id] : []), [isAll, courses, hasCourse, course.id]);

  // Đồng hồ giả lập: khung app lưu mốc t0 một lần, mọi chuỗi thời gian tương đối đọc `now` này (SRS 4.8 N6).
  useEnsureClock();
  const now = useSimNow();

  // N9: badge tính từ dữ liệu, giảm ngay khi hành động xảy ra; không bao giờ ghi số ở nav.ts.
  // Phiên thật không có vé / bài chấm mô phỏng nên badge luôn 0; chỉ phiên mô phỏng nạp gói tính badge.
  // Không dựng ở lần vẽ phía máy chủ (chưa có phiên ⇒ `realCourseId` null ⇒ trông như mô phỏng): HTML sẽ tham chiếu gói lười và mọi phiên thật tải nó.
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const demo = useDemoMode() && mounted;
  const [badges, setBadges] = useState({ inbox: 0, grading: 0 });

  // Chuông đọc GET /notifications (làm mới 30 s / khi tab lấy lại focus).
  const real = useRealNotifications(true, Boolean(identity)); // chưa có phiên thật ⇒ không mở /events (kết nối chung của tab dành cho người nghe khác)

  // Thanh bên và thanh dưới loại trừ nhau: chỉ gắn một bộ badge vào DOM ở mỗi bề rộng.
  const narrow = useMedia(NARROW);

  return (
    <div className={[s.shell, collapsed ? s.collapsed : ""].join(" ")}>
      <a href="#main" className={s.skip}>
        Bỏ qua điều hướng
      </a>

      <header className={s.topbar} data-part="topbar">
        <Link href="/" prefetch={false} className={s.mobileBrand} data-part="brand" aria-label="EduPilot — Hôm nay">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-edupilot-mark.svg" alt="" width={28} height={28} />
        </Link>

        {role === "admin" ? (
          <p className={s.scope}>Toàn hệ thống</p>
        ) : (
          <Popover
            align="start"
            width={300}
            label="Chọn lớp"
            trigger={(p) => (
              <button
                type="button"
                className={s.courseBtn}
                onClick={p.toggle}
                aria-expanded={p["aria-expanded"]}
                aria-haspopup="true"
                aria-label={realPending || !courseTitle ? "Chọn lớp" : `Chọn lớp, đang xem ${courseTitle}`}
                title={realPending ? undefined : (courseTitle ?? undefined)}
              >
                {realPending ? (
                  <span className={s.courseWait} aria-hidden="true" /> // lớp thật chưa tải: không hiện tên lớp mô phỏng rồi đổi (QC L2.10)
                ) : !hasCourse || !courseTitle ? (
                  <span className={s.courseCode}>{courseTitle ?? "Chọn lớp"}</span>
                ) : isAll ? (
                  <span className={s.courseCode} title="Tất cả lớp của tôi">Tất cả lớp của tôi</span>
                ) : (
                  <>
                    <span className={`${s.courseCode} ${s.courseId}`} title={realPicked?.class_code ?? course.code}>{realPicked?.class_code ?? course.code}</span>
                    {" "}
                    <span className={s.courseName} title={courseTitle ?? undefined}>
                      · {realPicked?.name ?? course.name}
                    </span>
                  </>
                )}
                <ChevronDown aria-hidden />
              </button>
            )}
          >
            {(close) => (
              <div className={s.coursePanel}>
                {narrow && courseTitle && <p className={s.courseCurrent}>{courseTitle}</p>}
                <p className={s.panelLabel}>{role === "student" ? "Lớp của bạn" : "Lớp bạn phụ trách"}</p>
                <MenuList
                  onPicked={close}
                  items={[
                    ...(realCourses
                      ? realCourses.map((c) => ({
                          label: (
                            <span className={s.courseOpt} title={`${c.class_code} · ${c.name}`}>
                              <span>{c.class_code} · {c.name}</span>
                              <span className={s.courseOptMeta}>{c.semester}</span>
                            </span>
                          ),
                          icon: !isAll && c.id === realCourseId ? <Check aria-hidden /> : <span className={s.iconGap} />,
                          onSelect: () => pickCourse(c.id) }))
                      : courses.map((c) => ({
                          label: (
                            <span className={s.courseOpt}>
                              <span>{c.label}</span>
                              <span className={s.courseOptMeta}>
                                {c.schedule}
                                {c.state === "new" ? " · lớp mới nhận" : ""}
                              </span>
                            </span>
                          ),
                          icon: !isAll && c.id === course.id ? <Check aria-hidden /> : <span className={s.iconGap} />,
                          onSelect: () => pickCourse(c.id) }))),
                    ...(canAll
                      ? [
                          {
                            label: "Tất cả lớp của tôi",
                            icon: isAll ? <Check aria-hidden /> : <span className={s.iconGap} />,
                            onSelect: () => pickCourse(ALL_COURSES) },
                        ]
                      : []),
                  ]}
                />
                <MenuDivider />
                <MenuList
                  onPicked={close}
                  items={
                    role === "student"
                      ? [{ label: "Tham gia lớp bằng mã", icon: <KeyRound aria-hidden />, onSelect: () => go("/join") }]
                      : [
                          { label: "Quản lý lớp này", icon: <Users aria-hidden />, onSelect: () => go("/class/members") },
                          ...(role === "teacher"
                            ? [{ label: "Mời trợ giảng", icon: <UserPlus aria-hidden />, onSelect: () => go("/class/members?tab=staff") }]
                            : []),
                        ]
                  }
                />
              </div>
            )}
          </Popover>
        )}

        <div className={s.topEnd}>
          <button type="button" className={s.search} onClick={openPalette}>
            <Search aria-hidden />
            <span className={s.searchText}>Tìm nhanh hoặc đi đến…</span>
            <span className={s.searchKey}>
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>

          <NotificationPopover
            items={real.items.map((n) => ({ ...n, href: withCourse(n.href, realCourseId) }))}
            unread={real.unread}
            failed={real.failed}
            stale={real.stale}
            onRead={(id) => real.markRead(id)}
          />

          <Popover
            width={260}
            label="Tài khoản"
            trigger={(p) => (
              <button type="button" className={s.profile} onClick={p.toggle} aria-expanded={p["aria-expanded"]} aria-haspopup="true">
                <span className={s.initials} aria-hidden>
                  {user.name
                    .split(" ")
                    .slice(-1)[0]
                    .slice(0, 1)}
                </span>
                <span className={s.profileRole}>
                  <span className="ep-sr-only">Tài khoản: </span>
                  {personName}
                </span>
                <ChevronDown aria-hidden />
              </button>
            )}
          >
            {(close) => (
              <div className={s.coursePanel}>
                <div className={s.who}>
                  <p className={s.whoName}>{personName}</p>
                  <p className={s.whoRole}>{ROLE_LABEL[role]}</p>
                  <p className={s.whoMail}>{identity ? identity.email || identity.sub : user.email}</p>
                </div>
                <MenuDivider />
                <MenuList
                  onPicked={close}
                  items={[
                    { label: "Tài khoản và bảo mật", icon: <ShieldCheck aria-hidden />, onSelect: () => go("/settings") },
                    ...(role === "teacher" || role === "admin"
                      ? [{ label: "Cài đặt hệ thống", icon: <Settings aria-hidden />, onSelect: () => go("/settings/llm") }]
                      : []),
                    {
                      label: "Đăng xuất",
                      icon: <LogOut aria-hidden />,
                      onSelect: () => {
                        const n = identity ? attendanceLogoutCount(identity.sub) : 0;
                        if (n > 0) setAskLogout(n);
                        else logout(); // thu hồi phiên ở máy chủ, xoá bộ nhớ, về /login
                      } },
                  ]}
                />
              </div>
            )}
          </Popover>
        </div>
      </header>

      {!narrow && (
      <aside ref={sideRef} className={s.sidebar} data-part="sidebar" data-collapsed={collapsed || undefined}>
        <Link href="/" prefetch={false} className={s.brand} data-part="brand" aria-label="EduPilot — Hôm nay">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={collapsed ? "/brand/logo-edupilot-mark.svg" : "/brand/logo-edupilot.svg"} alt="" height={32} className={collapsed ? s.logoMark : s.logo} />
        </Link>

        <nav
          className={s.nav}
          id="sidebar-nav"
          aria-label="Điều hướng chính"
          onMouseOver={(e) => pointTip(e.target)}
          onMouseOut={() => setNavTip(null)}
          onFocus={(e) => pointTip(e.target)}
          onBlur={() => setNavTip(null)}
          onScroll={() => setNavTip(null)}
        >
          {groups.map((g, gi) => (
            <div key={gi} className={s.group}>
              {g.label && !collapsed && <p className={s.groupLabel}>{g.label}</p>}
              <ul>
                {g.items.map((item) => (
                  <li key={item.href}>
                    <NavLink item={item} active={isActive(item.href)} collapsed={collapsed} badge={item.badgeKey ? badges[item.badgeKey] : 0} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {collapsed && navTip?.label && (
          <span className={s.navTip} data-part="nav-tip" aria-hidden="true" style={{ top: navTip.top }}>
            {navTip.label}
          </span>
        )}

        <div className={s.sideFoot}>
          {demo && !collapsed && <p className={s.demo}>Bản mô phỏng · dữ liệu giả</p>}
          {!mid && (
            <button type="button" className={s.collapse} onClick={() => setPrefCollapsed(!prefCollapsed)} aria-expanded={!prefCollapsed} aria-controls="sidebar-nav" aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}>
              {collapsed ? <PanelLeft aria-hidden /> : <PanelLeftClose aria-hidden />}
              {!collapsed && <span>Thu gọn</span>}
            </button>
          )}
        </div>
      </aside>
      )}

      {demo && <p className={s.demoMobile}>Bản mô phỏng · dữ liệu giả</p>}
      {role === "student" && realCourseId && <StudyTimeTracker />}
      {demo && (
        <Suspense fallback={null}>
          <DemoShellExtras scope={scope} now={now} onBadges={setBadges} />
        </Suspense>
      )}

      <main id="main" className={s.main} tabIndex={-1}>
        {!canOpen(role, pathname) ? (
          <Page kind="read">
            <PageHeader title="Bạn không có quyền xem màn này" meta={[whoCanOpen(pathname)]} primary={{ label: "Về Hôm nay", href: "/" }} />
          </Page>
        ) : !hasCourse && needsCourse(role, pathname) ? (
          <NoCourse />
        ) : MOCK_SCREENS_OFF && mockBackend(pathname) ? (
          <NoBackend />
        ) : (
          children
        )}
      </main>

      {narrow && (
        <>
          <nav ref={navRef} className={s.bottomNav} data-part="bottom-nav" aria-label="Điều hướng chính">
            {mobilePrimary.map((item) => (
              <BottomLink key={item.href} item={item} active={isActive(item.href)} badge={item.badgeKey ? badges[item.badgeKey] : 0} ariaLabel={role === "admin" && item.short ? item.label : undefined} />
            ))}
            {mobileMore.length > 0 && (
              <button type="button" className={[s.bottomItem, mobileMore.some((i) => isActive(i.href)) ? s.bottomActive : ""].join(" ")} onClick={() => setMore(true)}>
                <span className={s.bottomIcon}>
                  <MenuIcon aria-hidden />
                  {/* badge của mục nằm trong "Thêm" vẫn phải thấy được ở thanh dưới (SRS 4.8 N9) */}
                  {mobileMore.map((i) =>
                    i.badgeKey && badges[i.badgeKey] > 0 ? (
                      <span key={i.href} className={s.bottomBadge} data-part={`nav-badge-${i.badgeKey}`} title={i.label}>
                        {badges[i.badgeKey]}
                      </span>
                    ) : null,
                  )}
                </span>
                <span className={s.bottomLabel}>Thêm</span>
              </button>
            )}
          </nav>

          <Drawer open={more} onClose={() => setMore(false)} title="Thêm" sheet>
            <ul className={s.moreList}>
              {mobileMore.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} prefetch={false} className={s.moreItem} onClick={() => setMore(false)} aria-current={isActive(item.href) ? "page" : undefined}>
                    <item.icon aria-hidden />
                    <span>{item.label}</span>
                    {item.badgeKey && badges[item.badgeKey] > 0 ? <span className={s.badge}>{badges[item.badgeKey]}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Drawer>
        </>
      )}

      <ConfirmIrreversible
        open={askLogout > 0}
        onClose={() => setAskLogout(0)}
        onConfirm={() => {
          setAskLogout(0);
          logout();
        }}
        title="Còn điểm danh chưa lưu"
        consequence={`${askLogout} thay đổi chưa lên máy chủ sẽ bị xoá khỏi máy này.`}
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
      />
      {paletteTick > 0 && (
        <Suspense fallback={null}>
          <CommandPalette open={palette} tick={paletteTick} onClose={() => setPalette(false)} items={flat} />
        </Suspense>
      )}
    </div>
  );
}

function NavLink({ item, active, collapsed, badge }: { item: NavItem; active: boolean; collapsed: boolean; badge: number }) {
  const Icon = item.icon;
  const router = useRouter();
  // U4: không prefetch cả thanh bên lúc tải (8–12 yêu cầu RSC, 40–80 KB tranh băng thông với dữ liệu đầu trang); nạp khi rê chuột / focus
  return (
    <Link href={item.href} prefetch={false} onPointerEnter={() => router.prefetch(item.href)} onFocus={() => router.prefetch(item.href)} className={s.navItem} aria-current={active ? "page" : undefined} aria-label={collapsed ? item.label : undefined} title={collapsed ? item.label : undefined}>
      <Icon aria-hidden />
      <span className={s.navLabel}>{item.label}</span>
      {item.badgeKey && badge > 0 ? (
        <span className={s.badge} data-part={`nav-badge-${item.badgeKey}`}>
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

function BottomLink({ item, active, badge, ariaLabel }: { item: NavItem; active: boolean; badge: number; ariaLabel?: string }) {
  const Icon = item.icon;
  const router = useRouter();
  return (
    <Link href={item.href} prefetch={false} onPointerEnter={() => router.prefetch(item.href)} onFocus={() => router.prefetch(item.href)} className={[s.bottomItem, active ? s.bottomActive : ""].join(" ")} aria-current={active ? "page" : undefined} aria-label={ariaLabel}>
      <span className={s.bottomIcon}>
        <Icon aria-hidden />
        {item.badgeKey && badge > 0 ? (
          <span className={s.bottomBadge} data-part={`nav-badge-${item.badgeKey}`}>
            {badge}
          </span>
        ) : null}
      </span>
      <span className={s.bottomLabel}>{item.short ?? item.label}</span>
    </Link>
  );
}

/**
 * SV chưa vào lớp mở route cần lớp (SRS 4.3.2): một màn duy nhất trong khung app, URL giữ nguyên,
 * KHÔNG phải màn chặn quyền và không có dòng dữ liệu nào của lớp.
 */
function NoCourse() {
  return (
    <Page kind="read">
      <PageHeader title="Bạn chưa vào lớp nào" primary={{ label: "Tham gia lớp bằng mã", href: "/join" }} />
    </Page>
  );
}

/** Route chưa có backend (build `MOCK_SCREENS=0`): nói thật tiến độ, một nút kế tiếp; mục nav vẫn còn (US-PU-04 AC11). */
function NoBackend() {
  return (
    <Page kind="read">
      <div data-part="empty-no-backend">
        <PageHeader title="Màn này chưa sẵn sàng" primary={{ label: "Về Hôm nay", href: "/" }} />
      </div>
    </Page>
  );
}

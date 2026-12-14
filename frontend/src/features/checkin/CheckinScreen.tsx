"use client";

import { Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { formatTime } from "@/shared/lib/datetime";
import { useSession } from "@/shared/session/session";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { Button, EmptyState, Field, InlineNotice, Input, Page, PageHeader, Panel, Skeleton, StatusText, type HeaderAction } from "@/shared/ui";
import { signWithDeviceKey } from "./deviceKey";
import { hasAttestPlugin, nativeMockLocation, signNative } from "./nativeDevice";
import { canScanQr, hasBarcodeDetector, Scanner } from "./Scanner";
import { clearStash, markStashExpired, readStash, stashExpired, STASH_EVENT, takeStashExpired } from "./stash";
import s from "./CheckinScreen.module.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]+$/;
const GEO_LINE = "Lớp này kiểm tra vị trí khi điểm danh.";
const EXPIRED_MSG = "Mã đã hết hạn. Quét lại mã trên màn chiếu.";
/** Trần phần MẠNG của một lượt gửi điểm danh (DEF-MOB-03): quá hạn thì thôi «đang gửi» và cho «Thử lại» — không để treo vô hạn. Không tính thời gian người dùng đọc hộp quyền vị trí (DEF-MOB-08). */
const DEADLINE_MS = 15_000;
/** Trần RIÊNG của định vị (DEF-MOB-08): WebView/hộp quyền có thể không bao giờ gọi lại ⇒ coi như từ chối, vẫn gửi điểm danh (AC4/AC5). */
const GEO_CAP_MS = 10_000;

/** Chuẩn hoá mã ngắn đúng như máy chủ (`attendance.NormalizeCode`): bỏ khoảng trắng và `-`, in hoa, O→0, I/L→1. Rỗng / ký tự ngoài bảng ⇒ null. */
export function normalizeCode(raw: string): string | null {
  const t = raw.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return t !== "" && CROCKFORD.test(t) ? t : null;
}

type Input = { course: string; token: string } | { course: string; code: string };
type View =
  | { k: "sending"; btn?: string } // btn = nhãn nút dock vừa bấm: «đang gửi» giữ đúng nút đó (aria-disabled) để focus không rơi
  | { k: "done"; at: string }
  | { k: "entry"; error?: string; cam?: "denied" | "failed"; retry?: () => void; ready?: true }
  | { k: "scanning" }
  | { k: "error"; message: string; offline?: boolean; retry?: () => void }
  | { k: "limited"; until: number; secs: number; retry?: () => void };

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

type Geo = { lat: number; lng: number; accuracy_m: number; mock?: boolean } | { denied: true };
/** Kết quả lấy trước: `timeout` = hết trần 10 s khi hộp quyền còn mở (KHÁC từ chối thật) — DEF-MOB-10. */
type GeoAhead = Geo | { timeout: true };
function getGeo(): Promise<Geo> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ denied: true });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy }),
      () => resolve({ denied: true }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  });
}

/** `getGeo` nhưng không bao giờ treo: quá `GEO_CAP_MS` thì trả `timeout` (hộp quyền còn mở), người gọi quyết định gọi lại hay coi như từ chối. */
async function getGeoWithin(): Promise<GeoAhead> {
  const { promise, resolve } = Promise.withResolvers<GeoAhead>();
  const t = setTimeout(() => resolve({ timeout: true }), GEO_CAP_MS);
  try {
    return await Promise.race([getGeo(), promise]);
  } finally {
    clearTimeout(t);
  }
}

/** Một câu mỗi mã lỗi (US-AS-09 AC4, AC10). */
function describe(e: unknown, viaCode: boolean): { message: string; offline?: boolean } {
  if (!(e instanceof ApiError)) return { message: "Chưa điểm danh được. Thử lại." };
  if (e.code === "NETWORK" || e.code === "ABORTED") return { message: "Chưa có mạng.", offline: true }; // ABORTED = quá hạn 15 s của lượt gửi
  if (e.status === 403 || e.status === 404) return { message: "Bạn không thuộc lớp này." };
  if (viaCode && e.code === "CHECKIN_TOKEN_INVALID") return { message: "Mã không đúng hoặc đã hết hạn. Nhập mã đang hiện trên màn chiếu." };
  return { message: e.userMessage };
}

/** `/checkin` (DESIGN §14.8.2): token từ QR (đã cất ở layout) gửi MỘT lần; không có token ⇒ nhập mã ngắn hoặc quét trong app. */
export function CheckinScreen() {
  const { role, identity, realCourseId, realCourses } = useSession();
  const native = typeof window !== "undefined" && Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  // Có API là chưa đủ: thăm dò `qr_code` bất đồng bộ; trong lúc chờ coi như có (máy hỗ trợ không đổi hình), không hỗ trợ thì chuyển sang ô nhập mã.
  const [qrOk, setQrOk] = useState<boolean | null>(null);
  const canScan = native && hasBarcodeDetector() && qrOk !== false;
  // token đã cất ở layout (QR): đọc MỘT lần lúc dựng; AuthGate chỉ dựng màn này ở client nên không lệch khi hydrate
  const [stash, setStash] = useState(() => (typeof window === "undefined" ? null : readStash()));
  const [view, setView] = useState<View>(() => {
    // Trang đăng nhập chen giữa đã xoá token quá hạn: vẫn phải nói «hết hạn» một lần (DEF-MOB-07)
    if (typeof window !== "undefined" && takeStashExpired()) return { k: "error", message: EXPIRED_MSG };
    if (!stash) return { k: "entry" };
    if (!UUID.test(stash.c)) return { k: "error", message: "Liên kết không đúng." };
    if (stashExpired(stash)) {
      clearStash(); // token quá 60 s: bỏ khỏi sessionStorage, không để dùng lại sau khi tải lại
      markStashExpired(); // nhớ để lần dựng sau (sau đăng nhập) vẫn hiện câu hết hạn (DEF-MOB-07)
      return { k: "error", message: EXPIRED_MSG };
    }
    return { k: "sending" };
  });
  const [geoLine, setGeoLine] = useState(false);
  const [geoAhead, setGeoAhead] = useState<Promise<GeoAhead> | null>(null); // định vị đã xin TRƯỚC khi gửi (DEF-MOB-09): hộp quyền không chen vào lúc mã đang bay
  const [codeMode, setCodeMode] = useState(!canScan);
  useEffect(() => {
    if (!native || !hasBarcodeDetector()) return;
    let alive = true;
    void canScanQr().then((ok) => {
      if (!alive) return;
      setQrOk(ok);
      if (!ok) setCodeMode(true);
    });
    return () => {
      alive = false;
    };
  }, [native]);
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(0);
  // DEF-MOB-05: token MỚI trong URL (#token) luôn thắng stash cũ — kể cả khi trang không tải lại (chỉ đổi hash / bfcache).
  useEffect(() => {
    const pick = () => {
      const s = readStash();
      if (!s || !UUID.test(s.c)) return;
      if (stashExpired(s)) {
        // token mới cũng quá hạn: bỏ khỏi sessionStorage nhưng vẫn báo «hết hạn» (DEF-MOB-07)
        clearStash();
        markStashExpired();
        setView({ k: "error", message: EXPIRED_MSG });
        return;
      }
      setStash(s);
    };
    window.addEventListener(STASH_EVENT, pick);
    return () => window.removeEventListener(STASH_EVENT, pick);
  }, []);
  const sent = useRef(new Set<string>()); // token đã gửi (StrictMode chạy effect hai lần: cùng token chỉ gửi một lần)
  const again = useRef<(i: Input, btn?: string) => void>(() => undefined); // gửi lại cùng đầu vào (Thử lại, hết 429)
  const uid = identity?.sub ?? "";
  const course = realCourseId && realCourseId !== "all" ? realCourseId : "";
  const classCode = realCourses?.find((c) => c.id === course)?.class_code ?? "";
  // Lớp không bật điểm danh bằng mã (US-AS-15 AC16d): biết TRƯỚC khi sinh viên gõ gì; không ô nhập, không gọi POST. Chính sách do máy chủ trả cho mọi thành viên (US-AS-01 AC6).
  const policy = useQuery({
    queryKey: ["course-policy", course],
    queryFn: ({ signal }) =>
      apiClient.get<{ status?: string; attendance?: { self_checkin?: boolean; geo_check?: boolean } }>(`/courses/${course}`, { signal }).then((r) => r.data),
    enabled: role === "student" && course !== "" && !stash,
    staleTime: 30_000,
  });
  // Lớp đã LƯU TRỮ (DEF-MOB-01, SRS `COURSE_ARCHIVED`): nói đúng nguyên nhân, không lẫn với lớp tắt điểm danh bằng mã.
  const archived = !stash && policy.data?.status === "ARCHIVED";
  const disabled = !stash && !archived && view.k === "entry" && policy.data?.attendance?.self_checkin === false;
  const checking = !stash && view.k === "entry" && policy.isPending && policy.fetchStatus !== "idle"; // đang hỏi chính sách lớp: khung xương, chưa vẽ ô nhập

  // DEF-MOB-09 (US-AS-15 AC4): biết lớp kiểm tra vị trí ⇒ hiện câu và xin định vị NGAY khi mở màn, để mã 10 s không hết hạn trong lúc sinh viên đọc hộp quyền.
  const needsGeo = !stash && policy.data?.attendance?.geo_check === true;
  useEffect(() => {
    if (!needsGeo) return;
    void nextFrame().then(() => setGeoAhead((p) => p ?? getGeoWithin())); // câu «kiểm tra vị trí» vẽ bằng `needsGeo` (dưới)
  }, [needsGeo]);

  const submit = useCallback(
    async (inp: Input) => {
      const viaCode = "code" in inp;
      const retry = () => again.current(inp, "Thử lại");
      const retryAuto = () => again.current(inp, "Điểm danh"); // hết 429: gửi lại token, nút dock vẫn là «Điểm danh» đang khoá
      let timer: ReturnType<typeof setTimeout> | undefined;
      let keepStash = false;
      try {
        const msg = `edupilot-checkin-v1|${"code" in inp ? `code:${inp.code}` : inp.token}|${uid}`;
        // Định vị TRƯỚC: thời gian đọc hộp quyền không bị tính vào trần mạng (DEF-MOB-08)
        const probe = apiClient.get<{ attendance?: { self_checkin?: boolean; geo_check?: boolean } }>(`/courses/${inp.course}`); // apiClient đã có trần 15 s riêng
        const [policyRes, device] = await Promise.all([probe, hasAttestPlugin() ? signNative(msg) : signWithDeviceKey(msg)]); // app: khoá Keystore; web: WebCrypto
        const policy = policyRes.data.attendance;
        if (policy && policy.self_checkin === false) return setView(viaCode ? { k: "entry", error: "Lớp này không điểm danh bằng mã." } : { k: "error", message: "Lớp này không điểm danh bằng mã." });
        let geo: Geo | undefined;
        if (policy?.geo_check) {
          setGeoLine(true); // câu thông báo hiện TRƯỚC khi gọi định vị (Luật 91/2025 Đ31 k3)
          await nextFrame();
          // Đã xin lúc mở màn (DEF-MOB-09); hết trần khi hộp quyền còn mở thì lấy LẠI một lần — quyền đã cấp nên nhanh (DEF-MOB-10)
          let g: GeoAhead = await (geoAhead ?? getGeoWithin());
          if ("timeout" in g) g = await getGeoWithin();
          geo = "timeout" in g ? { denied: true } : g;
          if (hasAttestPlugin() && "lat" in geo) {
            const mock = await nativeMockLocation();
            if (mock !== undefined) geo = { ...geo, mock };
          }
        }
        // Trần 15 s chỉ phủ phần mạng (POST); GET chính sách đã chạy song song ở trên
        const ctrl = new AbortController();
        timer = setTimeout(() => ctrl.abort(), DEADLINE_MS);
        const { data } = await apiClient.post<{ checked_in_at: string; round: number }>(`/courses/${inp.course}/checkins`, {
          ...("code" in inp ? { code: inp.code } : { token: inp.token }),
          ...(device ? { device } : {}),
          ...(geo ? { geo } : {}),
        }, { signal: ctrl.signal });
        setView({ k: "done", at: formatTime(data.checked_in_at) });
      } catch (e) {
        // Phiên mất giữa lúc gửi (401 / SESSION_REVOKED): máy chủ chưa dùng token ⇒ giữ lại cho lượt sau đăng nhập (DEF-MOB-13, qc3 iOS SES-12)
        keepStash = e instanceof ApiError && (e.status === 401 || e.code === "SESSION_REVOKED");
        if (e instanceof ApiError && (e.status === 429 || e.code === "RATE_LIMITED")) {
          const secs = Math.max(1, Math.ceil(e.retryAfter ?? 10));
          setLeft(secs);
          return setView({ k: "limited", until: Date.now() + secs * 1000, secs, retry: viaCode ? undefined : retryAuto });
        }
        const d = describe(e, viaCode);
        setView(viaCode ? { k: "entry", error: d.message, retry: d.offline ? retry : undefined } : { k: "error", message: d.message, offline: d.offline, retry: d.offline ? retry : undefined });
      } finally {
        if ("token" in inp && !keepStash) clearStash(); // đã có kết cục: không để dùng lại sau khi tải lại
        if (timer) clearTimeout(timer);
        setGeoLine(false);
      }
    },
    [uid, geoAhead],
  );

  /** Bắt đầu một lượt từ thao tác của người dùng: khung xương trước, rồi gửi. */
  function begin(inp: Input, btn?: string) {
    setView({ k: "sending", btn });
    void submit(inp);
  }
  useEffect(() => {
    again.current = begin;
  });

  // Có token hợp lệ đã cất ⇒ gửi đúng một lần rồi xoá khỏi sessionStorage; mọi nhánh khác đã chốt ở trạng thái đầu.
  // setTimeout 0 (có dọn): StrictMode chạy effect hai lần nhưng chỉ lần sau còn hẹn.
  useEffect(() => {
    if (role !== "student" || !uid || !stash || !UUID.test(stash.c) || stashExpired(stash)) return; // lớp lấy từ token đã cất: không chờ /me/courses (bớt một vòng trên đường nóng)
    const t = setTimeout(() => {
      if (sent.current.has(stash.token)) return; // effect chạy lại (tải lại nền / bfcache): mỗi token chỉ dùng một lần
      sent.current.add(stash.token);
      setView({ k: "sending" }); // token chỉ bị xoá khi lượt gửi có kết cục (xem `submit`): mất phiên giữa chừng thì còn để gửi lại sau đăng nhập
      void submit({ course: stash.c, token: stash.token });
    }, 0);
    return () => clearTimeout(t);
  }, [role, uid, submit, stash]);

  // 429: đếm ngược từng giây (chỉ chữ nhìn thấy; trình đọc nghe lúc bắt đầu và lúc hết, US-AS-15 AC12); hết giờ thì mã ngắn quay về ô nhập, token tự gửi lại
  useEffect(() => {
    if (view.k !== "limited") return;
    const tick = () => {
      const n = Math.max(0, Math.ceil((view.until - Date.now()) / 1000));
      setLeft(n);
      if (n === 0) {
        if (view.retry) view.retry();
        else setView({ k: "entry", ready: true });
      }
    };
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [view]);

  // Back / vuốt quay lại khi đang quét: thoát khung quét về ô nhập mã, không rời /checkin (US-AS-15 AC7a). Vào khung quét đẩy một mục lịch sử; thoát bằng cách lùi mục đó.
  // Đổi trạng thái gỡ phần tử đang focus (ô nhập, nút) ⇒ focus rơi về body và TalkBack đọc lần lượt cả trang (DEF-MOB-15c): đặt focus vào mỏ neo rỗng của khối trạng thái, không thêm chữ.
  const anchor = useRef<HTMLSpanElement>(null);
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) return void (firstView.current = false);
    const a = document.activeElement;
    if (view.k === "scanning" || (a && a !== document.body)) return;
    const dock = document.querySelector<HTMLElement>("[data-part=checkin-dock] button"); // giữ nút dock nếu đang hiện (di động), không thì mỏ neo
    (dock?.offsetParent ? dock : anchor.current)?.focus({ preventScroll: true });
  }, [view.k]);
  const scanning = view.k === "scanning";
  useEffect(() => {
    if (!scanning) return;
    window.history.pushState({ ...(window.history.state as object | null), epScan: true }, "");
    const onPop = () => setView((v) => (v.k === "scanning" ? { k: "entry" } : v));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [scanning]);
  const leaveScan = () => {
    if ((window.history.state as { epScan?: boolean } | null)?.epScan) window.history.back(); // popstate đưa về ô nhập mã
    else setView((v) => (v.k === "scanning" ? { k: "entry" } : v));
  };

  // Quyền camera đã cấp lại ở Cài đặt hệ thống: khi trang hiện lại, trả nút «Quét mã điểm danh» và bỏ dòng từ chối, không xin quyền lặp (AC8)
  const camIssue = view.k === "entry" && view.cam !== undefined;
  useEffect(() => {
    if (!camIssue) return;
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      const back = () => {
        setCodeMode(false);
        setView((v) => (v.k === "entry" && v.cam ? { k: "entry" } : v));
      };
      const q = navigator.permissions?.query({ name: "camera" as PermissionName });
      if (!q) return back();
      q.then((p) => p.state !== "denied" && back(), back);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [camIssue]);

  if (role !== "student") return null;

  const liveText = view.k === "sending" ? "Đang gửi" : view.k === "done" ? `Đã điểm danh ${view.at}` : view.k === "limited" ? `Thử lại sau ${view.secs} giây.` : view.k === "entry" && view.ready ? "Thử lại" : "";
  const norm = normalizeCode(code);
  function sendCode() {
    if (!course) return;
    if (!norm) return setView({ k: "entry", error: "Mã không đúng hoặc đã hết hạn. Nhập mã đang hiện trên màn chiếu." });
    begin({ course, code: norm }, "Điểm danh");
  }
  function onScanned(v: { c: string; token: string }) {
    begin({ course: v.c, token: v.token });
    leaveScan();
  }

  let primary: HeaderAction | undefined;
  if (archived || disabled || checking) {
    primary = undefined;
  } else if (view.k === "entry") {
    if (view.retry) primary = { label: "Thử lại", onClick: view.retry, docked: true };
    else primary = canScan && !codeMode ? { label: "Quét mã điểm danh", onClick: () => setView({ k: "scanning" }), docked: true } : { label: "Điểm danh", onClick: sendCode, disabled: code.trim() === "" || !course, docked: true };
  } else if (view.k === "error") {
    if (view.retry) primary = { label: "Thử lại", onClick: view.retry, docked: true };
    else if (canScan) primary = { label: "Quét mã điểm danh", onClick: () => setView({ k: "scanning" }), docked: true };
  } else if (view.k === "limited") {
    primary = { label: "Điểm danh", disabled: true, docked: true }; // không `reason`: lý do có số giây đổi mỗi giây ⇒ TalkBack đọc lại nút đang focus (DEF-MOB-15b)
  } else if (view.k === "sending" && view.btn) {
    primary = { label: view.btn, disabled: true, docked: true };
  }

  return (
    <Page kind="read">
      <PageHeader title="Điểm danh" primary={primary} />
      {!stash && policy.isError && <ApiErrorNotice error={policy.error} showTechnical={false} onRetry={() => void policy.refetch()} />}
      <Panel>
        <div className={s.body} data-part="checkin" data-state={view.k} >
          <span ref={anchor} tabIndex={-1} className={s.anchor} data-part="checkin-anchor" />
          {(geoLine || needsGeo) && view.k !== "done" && <p className={s.geo} data-part="geo-line">{GEO_LINE}</p>}
          {/* MỘT vùng thông báo bền, mỗi kết cục đổi chữ đúng một lần (AC12; DEF-MOB-15d). Lúc xong nó là dòng nhìn thấy «Đã điểm danh». */}
          <div className={s.liveWrap}>
            {view.k === "done" && <Check aria-hidden className={s.check} />}
            <p role="status" className={view.k === "done" ? `ep-data ${s.done}` : "ep-sr-only"} data-part={view.k === "done" ? "done" : "checkin-live"}>{liveText}</p>
          </div>
          {view.k === "sending" && <div aria-hidden><Skeleton lines={2} label="Đang gửi" /></div>}
          {view.k === "scanning" && (
            <Scanner
              onCode={onScanned}
              onExit={leaveScan}
              onDenied={(cam) => {
                setCodeMode(true);
                setView({ k: "entry", cam });
              }}
            />
          )}
          {checking && <Skeleton lines={2} />}
          {archived && <p data-part="checkin-archived">Lớp này đã được lưu trữ.</p>}
          {disabled && <div data-part="checkin-disabled"><EmptyState title="Lớp này không điểm danh bằng mã" hint="Giảng viên điểm danh trực tiếp trên lớp." /></div>}
          {view.k === "entry" && !archived && !disabled && !checking && (canScan && !codeMode ? (
            <Button variant="ghost" onClick={() => setCodeMode(true)}>Nhập mã</Button>
          ) : (
            <form
              className={s.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim() !== "") sendCode();
              }}
            >
              <Field label="Mã điểm danh" error={view.error && <span role="alert">{view.error}</span>}>
                {(id, d) => (
                  <Input
                    id={id}
                    aria-describedby={d}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    inputMode="text"
                    maxLength={12}
                    placeholder="ABC 123"
                    invalid={Boolean(view.error)}
                    onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center" })} // bàn phím ảo mở: ô nằm TRÊN thanh dock (TC-AS09-24)
                  />
                )}
              </Field>
              {classCode && <p className="ep-meta">Lớp {classCode}</p>}
              {view.cam && <span role="alert"><StatusText tone="amber">{view.cam === "denied" ? "Chưa cấp quyền camera." : "Không mở được camera."}</StatusText></span>}
            </form>
          ))}
          {view.k === "error" && <InlineNotice tone="danger" compact>{view.message}</InlineNotice>}
          {view.k === "limited" && <p data-part="limited" aria-hidden>Thử lại sau {left} giây.</p>}
        </div>
      </Panel>
      {primary && (
        <div className={s.dock} data-part="checkin-dock" data-ep-header-dock>
          <Button variant="primary" aria-disabled={primary.disabled || undefined} onClick={primary.disabled ? undefined : primary.onClick}>{primary.label}</Button>
        </div>
      )}
    </Page>
  );
}

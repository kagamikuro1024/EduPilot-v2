import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { asDemo, asJwt } from "./support/session";
import { SID, chatApi, frame, json, msg, sse } from "./support/chat-fixtures";

// FEAT-escalation-notify: chuông thật (US-P4-02 AC2, AC9, AC11). Gateway giả bằng page.route theo hợp đồng thật (`GET /notifications`, `GET /events`).
const COURSE = "00000000-0000-7000-8000-00000000c001";
const note = (over: Record<string, unknown> = {}) => ({
  id: "00000000-0000-7000-8000-0000000000b1", type: "TICKET_NEW", title: "1 câu hỏi đang chờ giảng viên", body: "INT1006", link: `/inbox?course=${COURSE}`, course_id: COURSE,
  read_at: null, created_at: new Date().toISOString(), ...over,
});
const READY = 'retry: 3000\n\nevent: ready\ndata: {"conn_id":"c"}\n\n';
const bell = (page: Page) => page.getByRole("button", { name: /^Thông báo/ });

async function setup(page: Page, h: { list?: (n: number) => unknown; events?: Parameters<Page["route"]>[1] }) {
  await asJwt(page, "TEACHER", { email: "gv@ptit.edu.vn", fullName: "Giảng Viên Thử" });
  let gets = 0;
  await page.route("**/api/v1/notifications*", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    gets++;
    const body = h.list ? h.list(gets) : { items: [], next_cursor: null, unread_count: 0 };
    return typeof body === "object" && body && "status" in (body as object) ? r.fulfill(body as never) : r.fulfill(json(body));
  });
  await page.route("**/api/v1/events", h.events ?? ((r) => r.fulfill(sse(READY))));
  return () => gets;
}

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "mobile do ca 375 riêng");
});

test("bell realtime: khung SSE `notification` đổi chuông không cần tải lại trang", async ({ page }) => {
  const frameData = { ...note(), read: false, unread_count: 1 };
  let loaded: () => number = () => 0;
  loaded = await setup(page, {
    // khung tới SAU khi danh sách đầu đã tải (khung đẩy cập nhật bộ nhớ đệm đã có)
    events: async (r) => {
      while (loaded() < 1) await new Promise((res) => setTimeout(res, 50));
      await r.fulfill(sse(READY + frame("notification", frameData, "1000-1")));
    },
  });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveCount(1);
  await expect(page.locator("[data-part=bell-live]")).toHaveText("Có 1 thông báo mới");
  await bell(page).click();
  const first = page.locator("[data-part=notifications] li").first();
  await expect(first).toContainText("1 câu hỏi đang chờ giảng viên");
  await expect(first).toContainText("Hộp thư hỗ trợ");
  expect(await page.locator("[data-part=notifications]").innerText()).not.toMatch(/INT1006 ·|Nguyễn|MSSV/);
});

test("bell third tab falls back to polling: 429 SSE_LIMIT_REACHED không báo lỗi, chuông vẫn đúng từ GET /notifications", async ({ page }) => {
  await setup(page, {
    list: () => ({ items: [note({ title: "2 câu hỏi đang chờ giảng viên" })], next_cursor: null, unread_count: 2 }),
    events: (r) => r.fulfill(json({ code: "SSE_LIMIT_REACHED", message: "m", trace_id: "b".repeat(32), retry_after: 30 }, 429)),
  });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveCount(1);
  await bell(page).click();
  await expect(page.locator("[data-part=notifications] li").first()).toContainText("2 câu hỏi đang chờ giảng viên");
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
});

test("bell refresh error: làm mới thất bại giữ danh sách cũ, chỉ một dòng nhạt Chưa cập nhật được", async ({ page }) => {
  const gets = await setup(page, {
    list: (n) => (n === 1 ? { items: [note()], next_cursor: null, unread_count: 1 } : json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500)),
  });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange"))); // lấy lại focus → làm mới
  await expect.poll(() => gets(), { timeout: 15_000 }).toBeGreaterThan(1);
  await bell(page).click();
  await expect(page.getByText("Chưa cập nhật được")).toBeVisible();
  await expect(page.locator("[data-part=notifications] li").first()).toContainText("1 câu hỏi đang chờ giảng viên");
  await expect(page.getByText("Chưa tải được thông báo.")).toHaveCount(0);
});

// ---------- US-P4-03: hộp thư hỗ trợ thật (hàng chờ, nhận, trả lời, đóng) ----------
const TID = "00000000-0000-7000-8000-0000000000f7";
const SUB = "00000000-0000-7000-8000-0000000000a0"; // `sub` của JWT giả
const ticket = (over: Record<string, unknown> = {}) => ({
  id: TID, status: "OPEN", kind: "QUESTION", student: { id: "00000000-0000-7000-8000-0000000000a1", full_name: "Sinh Viên Thử" }, claimed_by: null, answered_by: null, age_minutes: 95, sla_stage: 0,
  reopened_count: 0, save_as_knowledge: false, course: { id: COURSE, class_code: "761987" }, version: 1, created_at: "2026-10-11T02:00:00Z", ...over,
});
const row = (t: ReturnType<typeof ticket>) => ({ id: t.id, status: t.status, kind: t.kind, student: t.student, question_preview: "Điểm chuyên cần tính thế nào?", age_minutes: t.age_minutes, claimed_by: t.claimed_by, sla_stage: 0, course: t.course });
const detail = (t: ReturnType<typeof ticket>) => ({
  ticket: t, question: { id: "q1", content: "Điểm chuyên cần tính thế nào?", created_at: t.created_at },
  ai_answer: { id: "a1", content: "Mình chưa tìm thấy quy định này.", created_at: t.created_at, confidence: "0.42" }, transcript: [],
});

/** Gateway giả cho hàng chờ: trạng thái ticket nằm trong closure, mỗi POST đổi nó như máy chủ thật. */
async function inboxApi(page: Page, opts: { answer?: (route: Parameters<Parameters<Page["route"]>[1]>[0]) => unknown; claim?: number } = {}) {
  const state = { t: ticket() };
  const calls: Array<{ method: string; path: string; body: string; headers: Record<string, string> }> = [];
  await page.route("**/api/v1/courses/*/tickets**", async (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    const path = new URL(req.url()).pathname.replace("/api/v1", "");
    if (req.method() === "GET") return r.fulfill(json(path.endsWith("/tickets") ? { items: [row(state.t)], next_cursor: null } : detail(state.t)));
    calls.push({ method: req.method(), path, body: req.postData() ?? "", headers: req.headers() });
    if (path.endsWith("/claim")) {
      if (opts.claim) state.t = ticket({ status: "CLAIMED", claimed_by: { id: "other", full_name: "Cô Hoa" }, version: 2 }); // người kia nhận trước
      if (opts.claim) return r.fulfill(json({ code: "TICKET_ALREADY_CLAIMED", message: "m", trace_id: "b".repeat(32), details: { claimed_by: { id: "x", full_name: "Cô Hoa" } } }, opts.claim));
      state.t = ticket({ status: "CLAIMED", claimed_by: { id: SUB, full_name: "Giảng Viên Thử" }, version: 2 });
      return r.fulfill(json({ ticket: state.t }));
    }
    if (path.endsWith("/answer")) {
      if (opts.answer) return opts.answer(r);
      state.t = ticket({ status: "ANSWERED", answered_by: { id: SUB, full_name: "Giảng Viên Thử" }, version: 3 });
      return r.fulfill(json({ ticket: state.t, message: { id: "m1", content: "x", created_at: state.t.created_at } }));
    }
    return r.fulfill(json({ ticket: state.t }));
  });
  return { calls, state };
}

test("inbox: danh sách → chi tiết → Nhận → soạn → Gửi; trả lời có khoá Idempotency và nháp được xoá sau khi gửi", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const api = await inboxApi(page);
  await page.goto("/inbox");
  const list = page.locator("[data-part=inbox-list]");
  await expect(list.getByText("Sinh Viên Thử")).toBeVisible();
  await expect(list.getByText("Điểm chuyên cần tính thế nào?")).toBeVisible();
  const detailPane = page.locator("[data-part=inbox-detail]");
  await expect(detailPane.getByText("Mình chưa tìm thấy quy định này.")).toBeVisible();
  await expect(detailPane.getByRole("textbox")).toHaveCount(0); // chưa nhận thì chưa soạn
  await detailPane.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = detailPane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await expect(box).toBeVisible();
  expect(api.calls[0].path).toMatch(/\/tickets\/.+\/claim$/);
  await box.fill("Em xem lại bài 3 nhé.");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide"))); // nháp lưu ngay khi rời trang
  expect(await page.evaluate((k) => localStorage.getItem(k), `ep:draft:${SUB}:ticket:${TID}`)).toContain("Em xem lại bài 3 nhé.");
  await box.press("Enter");
  await expect.poll(() => api.calls.some((c) => c.path.endsWith("/answer"))).toBe(true);
  const post = api.calls.find((c) => c.path.endsWith("/answer"))!;
  expect(post.headers["idempotency-key"]).toMatch(/^ep-[0-9a-f-]{36}$/);
  expect(JSON.parse(post.body)).toMatchObject({ body: "Em xem lại bài 3 nhé.", version: 2 });
  await expect(detailPane.getByText("Giảng Viên Thử đã trả lời.")).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), `ep:draft:${SUB}:ticket:${TID}`)).toBeNull();
});

test("inbox PII: thông tin của sinh viên khác (422 PII_IN_ANSWER) giữ nguyên chữ đã gõ và báo ngay tại ô soạn", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const api = await inboxApi(page, { answer: (r) => r.fulfill(json({ code: "PII_IN_ANSWER", message: "m", trace_id: "b".repeat(32), details: [{ start: 3, end: 9, kind: "NAME" }] }, 422)) });
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = pane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await box.fill("Bạn Nguyễn Văn B cũng hỏi.");
  await box.press("Enter");
  await expect(pane.getByRole("alert")).toContainText(/thông tin|sinh viên/i);
  await expect(box).toHaveValue("Bạn Nguyễn Văn B cũng hỏi.");
  expect(api.calls.filter((c) => c.path.endsWith("/answer"))).toHaveLength(1);
});

test("inbox claim conflict: người khác đã nhận (409) → làm tươi, không có ô soạn, thấy tên người nhận", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await inboxApi(page, { claim: 409 });
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  await expect(pane.getByText("Cô Hoa đã nhận.")).toBeVisible();
  await expect(pane.getByRole("textbox")).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`S10-24 @${width}: nhận phiếu gặp 409, nạp chi tiết lỗi, Thử lại chỉ GET đúng phiếu`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await asDemo(context, "teacher");
    const { calls, state } = await inboxApi(page, { claim: 409 });
    const base = `/courses/${COURSE}/tickets/${TID}`;
    let reload = 0;
    await page.route(`**/api/v1${base}`, (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
      if (state.t.status === "CLAIMED" && ++reload === 1) return r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500));
      return r.fulfill(json(detail(state.t)));
    });
    await page.goto(`/inbox?ticket=${TID}`);
    const pane = page.locator("[data-part=inbox-detail]");
    await pane.getByRole("button", { name: "Nhận", exact: true }).click();
    await expect(pane.getByRole("alert")).toBeVisible();
    await expect(pane.getByRole("textbox")).toHaveCount(0);
    await expect(pane.getByRole("button", { name: "Nhận", exact: true })).toHaveCount(0);
    await pane.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(pane.getByText("Cô Hoa đã nhận.", { exact: true })).toBeVisible();
    await expect(pane.getByRole("textbox")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`ticket=${TID}$`));
    expect(reload).toBe(2);
    expect(calls.map((c) => [c.method, c.path, JSON.parse(c.body)])).toEqual([["POST", `${base}/claim`, { version: 1 }]]);
  });
}

for (const wake of ["SSE", "refocus", "retry GET", "refocus đổi người nhận"] as const) {
  test(`S10-24: thua nhận phiếu, chỉ nhận lại với version mới qua ${wake}`, async ({ page, context }) => {
    await page.setViewportSize({ width: wake === "SSE" ? 1440 : 390, height: 900 });
    if (wake.startsWith("refocus")) await page.clock.install();
    await asDemo(context, "teacher");

    const base = `/courses/${COURSE}/tickets/${TID}`;
    const writes: Array<[string, unknown]> = [];
    let current = ticket();
    let claimLost = false;
    let detailReadsAfterConflict = 0;
    let finishClaim!: () => void;
    const claimResponse = new Promise<void>((resolve) => { finishClaim = resolve; });
    let sendNotification!: () => void;
    const notification = new Promise<void>((resolve) => { sendNotification = resolve; });
    await page.route("**/api/v1/events", async r => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
      await notification;
      return r.fulfill(sse(READY + frame("notification", { ...note(), read: false, unread_count: 1 }, "1000-1"))).catch(() => undefined);
    });
    await page.route("**/api/v1/courses/*/tickets**", async r => {
      const req = r.request();
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
      const path = new URL(req.url()).pathname.replace("/api/v1", "");
      if (req.method() === "GET") {
        if (path === base) {
          if (claimLost && ++detailReadsAfterConflict === 1 && wake === "retry GET")
            return r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500));
          return r.fulfill(json(detail(current)));
        }
        return r.fulfill(json({ items: current.status === "OPEN" ? [row(current)] : [], next_cursor: null }));
      }
      writes.push([path, req.postDataJSON()]);
      if (!claimLost && path === `${base}/claim`) {
        await claimResponse;
        claimLost = true;
        // Nhánh retry: người kia đã nhả trước cả GET đầu, không quan sát được CLAIMED.
        if (wake === "retry GET") current = ticket({ version: 3 });
        // Nhánh SSE: lần nạp ngay sau 409 vẫn trả OPEN v1.
        if (wake.startsWith("refocus")) current = ticket({ version: 2, status: "CLAIMED", claimed_by: { id: "other", full_name: "Cô Hoa" } });
        return r.fulfill(json({ code: "TICKET_ALREADY_CLAIMED", message: "m", trace_id: "b".repeat(32), details: { claimed_by: { id: "other", full_name: "Cô Hoa" }, claimed_at: "2026-10-11T03:07:00Z" } }, 409));
      }
      if (path === `${base}/claim`) {
        current = ticket({ version: current.version + 1, status: "CLAIMED", claimed_by: { id: SUB, full_name: "Giảng Viên Thử" } });
        return r.fulfill(json({ ticket: current }));
      }
      throw new Error(`Ghi ngoài kịch bản: ${path}`);
    });

    try {
      await page.goto(`/inbox?ticket=${TID}`);
      const pane = page.locator("[data-part=inbox-detail]");
      const claim = pane.getByRole("button", { name: "Nhận", exact: true });
      const close = pane.getByRole("button", { name: "Đóng không trả lời", exact: true });
      const reasons = pane.getByRole("group", { name: "Lý do đóng" });
      await close.click();
      await expect(reasons).toBeVisible();
      await claim.click();
      await expect(reasons.getByRole("button", { name: "Ngoài phạm vi" })).toBeDisabled();
      await expect(close).toBeDisabled();
      finishClaim();

      if (wake === "retry GET") {
        await expect(pane.getByRole("alert")).toBeVisible();
        await expect(claim).toHaveCount(0);
        await expect(reasons).toHaveCount(0);
        await pane.getByRole("button", { name: "Thử lại", exact: true }).click();
        expect(writes).toEqual([[`${base}/claim`, { version: 1 }]]);
      } else {
        const refocus = async () => {
          await page.clock.fastForward(31_000); // GET thành stale; không chờ 30 giây thật
          await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
        };
        await expect(pane.getByText("Cô Hoa đã nhận lúc 10:07.", { exact: true })).toBeVisible();
        await expect(claim).toHaveCount(0);
        await expect(reasons).toHaveCount(0);
        await expect(close).toHaveCount(0);
        await expect.poll(() => detailReadsAfterConflict).toBe(1);
        if (wake === "SSE") {
          await expect(pane.getByText("Đang chờ", { exact: true })).toBeVisible(); // GET v1 không gỡ guard
        } else {
          await expect(pane.getByText("Đã nhận", { exact: true })).toBeVisible(); // GET v2
          await expect(page.locator(`[data-ticket-id="${TID}"]`)).toHaveCount(0);
        }
        if (wake === "refocus đổi người nhận") {
          current = ticket({ version: 3, status: "CLAIMED", claimed_by: { id: "third", full_name: "Thầy Minh" } });
          await refocus();
          await expect(pane.getByText("Thầy Minh đã nhận.", { exact: true })).toBeVisible();
          await expect(pane.getByText(/Cô Hoa đã nhận/)).toHaveCount(0);
          await expect(claim).toHaveCount(0);
        }
        current = ticket({ version: wake === "refocus đổi người nhận" ? 4 : 3 });
        if (wake === "SSE") sendNotification();
        else await refocus();
      }
      await expect(claim).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`ticket=${TID}$`));
      await expect(pane.getByText(/Cô Hoa đã nhận/)).toHaveCount(0);
      await expect(reasons).toHaveCount(0);
      expect(writes).toEqual([[`${base}/claim`, { version: 1 }]]);
      await claim.click();
      await expect(pane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" })).toBeVisible();
      expect(writes).toEqual([[`${base}/claim`, { version: 1 }], [`${base}/claim`, { version: wake === "refocus đổi người nhận" ? 4 : 3 }]]);
    } finally {
      finishClaim();
      sendNotification();
    }
  });
}

test("S10-24 @390: đổi lớp khi đang xem phiếu A, thấy danh sách B, không hỏi A dưới B", async ({ page }) => {
  const nextCourse = "00000000-0000-7000-8000-00000000c002";
  const nextTicket = "00000000-0000-7000-8000-0000000000f8";
  const a = ticket();
  const b = ticket({ id: nextTicket, student: { id: "student-b", full_name: "Sinh viên lớp B" }, course: { id: nextCourse, class_code: "761988" } });
  const details: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await asJwt(page, "TEACHER");
  await page.route("**/api/v1/me/courses**", r => r.fulfill(json({ items: [
    { course: { id: COURSE, class_code: "761987", name: "Lớp A", course_code: "INT1006" }, role_in_course: "TEACHER", enrollment_status: "ACTIVE" },
    { course: { id: nextCourse, class_code: "761988", name: "Lớp B", course_code: "INT1006" }, role_in_course: "TEACHER", enrollment_status: "ACTIVE" },
  ], next_cursor: null })));
  await page.route("**/api/v1/courses/*/tickets**", r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    const path = new URL(r.request().url()).pathname;
    const t = path.includes(nextCourse) ? b : a;
    if (path.endsWith("/tickets")) return r.fulfill(json({ items: [row(t)], next_cursor: null }));
    details.push(path);
    return r.fulfill(path.endsWith(`/${t.id}`) ? json(detail(t)) : json({ code: "NOT_FOUND", message: "m", trace_id: "b".repeat(32) }, 404));
  });
  await page.goto(`/inbox?course=${COURSE}&ticket=${TID}`);
  await expect(page.locator("[data-part=inbox-detail]").getByRole("heading", { name: "Sinh Viên Thử" })).toBeVisible();
  await page.getByRole("button", { name: /^Chọn lớp, đang xem/ }).click();
  await page.getByRole("dialog", { name: "Chọn lớp" }).getByRole("menuitem", { name: /761988/ }).click();
  const list = page.locator("[data-part=inbox-list]");
  await expect(list.getByText("Sinh viên lớp B", { exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]ticket=/);
  await expect(page.locator("[data-part=inbox-detail]").getByRole("heading", { name: "Sinh Viên Thử" })).toHaveCount(0);
  await list.locator(`[data-ticket-id="${nextTicket}"]`).click();
  await expect(page.locator("[data-part=inbox-detail]").getByRole("heading", { name: "Sinh viên lớp B" })).toBeVisible();
  expect(details).toContain(`/api/v1/courses/${nextCourse}/tickets/${nextTicket}`);
  expect(details).not.toContain(`/api/v1/courses/${nextCourse}/tickets/${TID}`);
});

test("S10-24 @390: Back từ phiếu giữa danh sách dài giữ đúng hàng và vị trí", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await asDemo(context, "ta");
  const many = Array.from({ length: 26 }, (_, i) => ticket({ id: `long-${i + 1}`, student: { id: `sv-${i + 1}`, full_name: `Sinh viên ${i + 1}` } }));
  await page.route("**/api/v1/courses/*/tickets**", (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-1);
    const one = many.find(t => t.id === id);
    return r.fulfill(json(one ? detail(one) : { items: many.map(row), next_cursor: null }));
  });
  await page.goto("/inbox");
  const target = page.locator('[data-ticket-id="long-17"]');
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeInViewport();
  const y = (await target.boundingBox())!.y;
  await target.click();
  await expect(page).toHaveURL(/ticket=long-17$/);
  await expect(page.locator("[data-part=inbox-detail]").getByRole("heading", { name: "Sinh viên 17", exact: true })).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(target).toBeInViewport();
  await expect.poll(async () => Math.abs((await target.boundingBox())!.y - y)).toBeLessThanOrEqual(1);
});

test("inbox 375: danh sách → chi tiết qua ?ticket=, nút Hộp thư quay lại, không tràn ngang", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await inboxApi(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/inbox");
  await page.locator("[data-ticket-id]").first().click();
  await expect(page).toHaveURL(/\?ticket=/);
  await expect(page.getByRole("button", { name: "Hộp thư", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Hộp thư", exact: true }).click();
  await expect(page).not.toHaveURL(/\?ticket=/);
});

test("answer appears in student chat: tin của giảng viên hiện tên + vai, không có Hữu ích / Không hữu ích, và đánh dấu đã đọc thông báo của phiên", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  const staff = msg({ id: "s1", content: "Em xem lại bài 3 nhé.", citations: [], blocks: [{ kind: "ticket", data: { ticket_id: TID, answered_by: { full_name: "Nguyễn Thị Hoa", role: "TEACHER" } } }] });
  const read: string[] = [];
  await page.route("**/api/v1/notifications/read", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    read.push(r.request().postData() ?? "");
    return r.fulfill(json({ updated: 1 }));
  });
  await chatApi(page, {
    "GET /chat/sessions": json({ items: [{ id: SID, title: "Câu hỏi", last_message_at: "2026-10-11T02:00:00Z", document_id: null }], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: json({ items: [staff, msg({ id: "u1", role: "USER", content: "Hỏi gì đó", citations: [] })], next_cursor: null, open_tickets: 0 }),
  });
  await page.goto(`/chat?session=${SID}`);
  const thread = page.locator("[data-part=chat-thread]");
  await expect(thread.locator("[data-part=staff-answer]")).toContainText("Giảng viên · Nguyễn Thị Hoa");
  await expect(thread.locator("[data-part=staff-answer]")).toContainText("Em xem lại bài 3 nhé.");
  await expect(thread.getByRole("button", { name: "Hữu ích", exact: true })).toHaveCount(0);
  await expect.poll(() => read.length).toBe(1);
  expect(JSON.parse(read[0])).toEqual({ link: `/chat?session=${SID}` });
});

test("inbox draft per ticket: nháp còn nguyên sau khi tải lại trang", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await inboxApi(page);
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  await pane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" }).fill("Nháp dang dở");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.reload();
  await expect(page.locator("[data-part=inbox-detail]").getByRole("textbox", { name: "Câu trả lời gửi sinh viên" })).toHaveValue("Nháp dang dở");
});

test("inbox send failure keeps draft: lỗi 500 giữ chữ, Thử lại dùng lại cùng khoá Idempotency", async ({ page, context }) => {
  await asDemo(context, "teacher");
  let n = 0;
  const api = await inboxApi(page, {
    answer: (r) => {
      n++;
      if (n === 1) return r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500));
      api.state.t = ticket({ status: "ANSWERED", answered_by: { id: SUB, full_name: "Giảng Viên Thử" }, version: 3 });
      return r.fulfill(json({ ticket: api.state.t, message: { id: "m1", content: "x", created_at: "2026-10-11T02:00:00Z" } }));
    },
  });
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = pane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await box.fill("Trả lời quan trọng");
  await box.press("Enter");
  await expect(pane.getByRole("button", { name: "Gửi lại" })).toBeVisible();
  await expect(box).toHaveValue("Trả lời quan trọng");
  await pane.getByRole("button", { name: "Gửi lại" }).click();
  await expect(pane.getByText("Giảng Viên Thử đã trả lời.")).toBeVisible();
  const posts = api.calls.filter((c) => c.path.endsWith("/answer"));
  expect(posts).toHaveLength(2);
  expect(posts[1].headers["idempotency-key"]).toBe(posts[0].headers["idempotency-key"]);
});

test("inbox states: rỗng không nút (tab Tất cả đã có), lỗi có Thử lại mà không mất dữ liệu", async ({ page, context }) => {
  await asDemo(context, "teacher");
  let mode: "empty" | "error" = "empty";
  await page.route("**/api/v1/courses/*/tickets**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    return mode === "empty" ? r.fulfill(json({ items: [], next_cursor: null })) : r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500));
  });
  await page.goto("/inbox");
  const empty = page.getByText("Chưa có câu hỏi cần xử lý", { exact: true });
  await expect(empty).toBeVisible();
  expect(Math.abs((await empty.boundingBox())!.x - (await page.getByRole("heading", { level: 1, name: "Hộp thư hỗ trợ" }).boundingBox())!.x)).toBeLessThanOrEqual(1);
  await expect(page.getByRole("button", { name: "Xem tất cả" })).toHaveCount(0); // rỗng không lặp tab «Tất cả» (§23.4)
  mode = "error";
  await page.getByRole("radio", { name: "Tất cả" }).click();
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
  mode = "empty";
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Chưa có câu hỏi cần xử lý", { exact: true })).toBeVisible();
});

test("inbox all courses: chế độ Tất cả lớp của tôi gọi /me/tickets và mỗi dòng ghi mã lớp", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await page.addInitScript(() => localStorage.setItem("ep:ui:course", "all"));
  const urls: string[] = [];
  await page.route("**/api/v1/me/tickets**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    urls.push(r.request().url());
    return r.fulfill(json({ items: [row(ticket()), { ...row(ticket({ id: "00000000-0000-7000-8000-0000000000f8" })), course: { id: "c2", class_code: "761988" } }], next_cursor: null }));
  });
  await page.goto("/inbox");
  const list = page.locator("[data-part=inbox-list]");
  await expect(list).toContainText("761987");
  await expect(list).toContainText("761988");
  expect(urls[0]).toContain("status=OPEN");
});

test("inbox shortcuts: J / K đổi ticket, R vào ô soạn, không kích hoạt khi đang gõ", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const second = ticket({ id: "00000000-0000-7000-8000-0000000000f8", student: { id: "s2", full_name: "Sinh Viên Hai" } });
  await page.route("**/api/v1/courses/*/tickets**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/tickets")) return r.fulfill(json({ items: [row(ticket()), row(second)], next_cursor: null }));
    return r.fulfill(json(detail(path.endsWith("f8") ? second : ticket({ status: "CLAIMED", claimed_by: { id: SUB, full_name: "Giảng Viên Thử" } }))));
  });
  await page.goto("/inbox");
  await expect(page.locator("[data-part=inbox-list]").getByText("Sinh Viên Hai")).toBeVisible();
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/ticket=.*f8/);
  await expect(page.locator("[data-part=inbox-detail]").getByRole("heading", { name: "Sinh Viên Hai" })).toBeVisible();
  await page.keyboard.press("k");
  await expect(page).not.toHaveURL(/ticket=.*f8/);
  await expect(page).toHaveURL(/ticket=/);
  await page.keyboard.press("r");
  const box = page.locator("[data-part=inbox-detail]").getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await expect(box).toBeFocused();
  await page.keyboard.type("jjkk");
  await expect(box).toHaveValue("jjkk");
  await expect(page).toHaveURL(/ticket=(?!.*f8)/);
});

/** Hai phiếu OPEN; danh sách lọc theo `status=` như máy chủ thật, Nhận / Trả lời đổi trạng thái. */
async function twoTickets(page: Page) {
  const ids = [TID, "00000000-0000-7000-8000-0000000000f8"];
  const st: Record<string, ReturnType<typeof ticket>> = {
    [ids[0]]: ticket({ id: ids[0] }),
    [ids[1]]: ticket({ id: ids[1], student: { id: "s2", full_name: "Sinh Viên Hai" } }),
  };
  await page.route("**/api/v1/courses/*/tickets**", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    const u = new URL(req.url());
    const path = u.pathname.replace("/api/v1", "");
    if (req.method() === "GET") {
      if (path.endsWith("/tickets")) {
        const want = u.searchParams.get("status");
        return r.fulfill(json({ items: ids.map((i) => st[i]).filter((t) => !want || t.status === want).map(row), next_cursor: null }));
      }
      return r.fulfill(json(detail(st[ids.find((i) => path.includes(i))!])));
    }
    const id = ids.find((i) => path.includes(i))!;
    const mine = { id: SUB, full_name: "Giảng Viên Thử" };
    st[id] = path.endsWith("/claim") ? ticket({ ...st[id], status: "CLAIMED", claimed_by: mine, version: 2 }) : ticket({ ...st[id], status: "ANSWERED", answered_by: mine, version: 3 });
    return r.fulfill(json({ ticket: st[id], message: { id: "m1", content: "x", created_at: st[id].created_at } }));
  });
  return ids;
}

test("inbox Ctrl+↵ (DEF-R7-04, AC11): bộ lọc «Đang chờ», phiếu đã Nhận rời danh sách — gửi xong vẫn sang phiếu kế", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "đo một lần");
  await asDemo(context, "teacher");
  const ids = await twoTickets(page);
  await page.goto("/inbox");
  const detailPane = page.locator("[data-part=inbox-detail]");
  await page.locator("[data-part=inbox-list]").getByText("Sinh Viên Thử").click(); // chọn phiếu: ?ticket= của phiếu này
  await detailPane.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = detailPane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await box.fill("Em xem lại bài 3 nhé.");
  await box.press("Control+Enter");
  await expect(page).toHaveURL(new RegExp(`ticket=${ids[1]}`));
  await expect(detailPane.getByRole("heading", { name: "Sinh Viên Hai" })).toBeVisible();
});

test("inbox 375 (DEF-R7-05, AC10): ô trả lời dính đáy, nằm ngay trên thanh điều hướng dưới", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await asDemo(context, "teacher");
  await twoTickets(page);
  await page.goto(`/inbox?ticket=${TID}`);
  await page.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = page.locator("[data-part=inbox-reply]");
  await expect(box.getByRole("textbox")).toBeVisible();
  const vh = page.viewportSize()!.height;
  const bottom = await box.evaluate((e) => e.getBoundingClientRect().bottom);
  const pane = await page.locator("[data-part=inbox-detail]").evaluate((e) => e.parentElement!.getBoundingClientRect().bottom);
  expect(bottom).toBeGreaterThan(pane - 24); // sát đáy ngăn chi tiết, không lơ lửng giữa trang
  expect(bottom).toBeLessThanOrEqual(Math.min(pane, vh - 56) + 1);
});

for (const [w, h] of [[1440, 900], [375, 812]] as const) {
  test(`inbox empty filter @${w} (DEF-R7-11, P-11-81): bộ lọc «Đã nhận» rỗng khi lớp còn phiếu khác → «Không có câu hỏi trong bộ lọc này»; lớp không có phiếu → «Chưa có câu hỏi cần xử lý»`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await asDemo(context, "teacher");
    let classHasTickets = true;
    await page.route("**/api/v1/courses/*/tickets**", (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
      const want = new URL(r.request().url()).searchParams.get("status");
      return r.fulfill(json({ items: classHasTickets && want === "ALL" ? [row(ticket({ status: "ANSWERED" }))] : [], next_cursor: null }));
    });
    await page.goto("/inbox");
    await expect(page.getByText("Không có câu hỏi trong bộ lọc này", { exact: true })).toBeVisible(); // «Đang chờ» rỗng, lớp còn phiếu đã trả lời
    await page.getByRole("radio", { name: "Đã nhận" }).click();
    await expect(page.getByText("Không có câu hỏi trong bộ lọc này", { exact: true })).toBeVisible();
    await expect(page.getByText("Chưa có câu hỏi cần xử lý", { exact: true })).toHaveCount(0);
    classHasTickets = false;
    await page.reload();
    const empty = page.getByText("Chưa có câu hỏi cần xử lý", { exact: true });
    await expect(empty).toBeVisible();
    const all = page.getByRole("radio", { name: "Tất cả", exact: true });
    const h1 = page.getByRole("heading", { level: 1, name: "Hộp thư hỗ trợ" });
    expect(Math.abs((await empty.boundingBox())!.x - (await h1.boundingBox())!.x)).toBeLessThanOrEqual(1);
    if (w === 375) {
      const hit = (await all.boundingBox())!;
      expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    }
  });
}

test("bell count: số chưa đọc trên chuông, tối đa 9+", async ({ page }) => {
  await setup(page, { list: () => ({ items: [note()], next_cursor: null, unread_count: 15 }) });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveText("9+");
  await expect(bell(page)).toHaveAttribute("aria-label", "Thông báo, 9+ chưa đọc"); // P-11-39: nhãn chứa chữ nhìn thấy «9+»
});

test("bell count small: 3 chưa đọc hiện đúng số 3", async ({ page }) => {
  await setup(page, { list: () => ({ items: [note()], next_cursor: null, unread_count: 3 }) });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveText("3");
});

test("axe: nút đầu trang (tìm nhanh, chuông 9+, tài khoản) có tên chứa chữ nhìn thấy (WCAG 2.5.3; DEF-R5-01)", async ({ page }) => {
  await setup(page, { list: () => ({ items: [note()], next_cursor: null, unread_count: 58 }) });
  await page.goto("/");
  await expect(page.locator("[data-part=bell-dot]")).toHaveText("9+");
  const r = await new AxeBuilder({ page }).withRules(["label-content-name-mismatch"]).analyze();
  expect(r.violations.flatMap((v) => v.nodes.map((n) => n.html.slice(0, 80)))).toEqual([]);
});

test("bell no jump: thông báo mới chèn lên đầu lúc đang mở không làm nhảy mục đang đọc", async ({ page }) => {
  let push = false;
  const items = [1, 2, 3].map((i) => note({ id: `00000000-0000-7000-8000-00000000000${i}`, title: `Thông báo số ${i}` }));
  await setup(page, {
    list: () => ({ items, next_cursor: null, unread_count: 3 }),
    events: async (r) => {
      while (!push) await new Promise((res) => setTimeout(res, 50));
      await r.fulfill(sse(READY + frame("notification", { ...note({ id: "00000000-0000-7000-8000-0000000000ff", title: "Thông báo mới nhất" }), read: false, unread_count: 4 }, "1000-1")));
    },
  });
  await page.goto("/");
  await bell(page).click();
  const second = page.locator("[data-part=notifications] li", { hasText: "Thông báo số 2" });
  await expect(second).toBeVisible();
  await page.waitForTimeout(500); // khung mở xong animation
  const before = (await second.boundingBox())!.y;
  push = true;
  await expect(page.locator("[data-part=notifications] li").first()).toContainText("Thông báo mới nhất");
  await page.waitForTimeout(200);
  const after = (await second.boundingBox())!.y;
  expect(Math.abs(after - before)).toBeLessThan(1.5);
});

// ---------- US-P4-04: công tắc thư và thư lỗi ----------
async function settingsApi(page: Page, start: Record<string, unknown>) {
  const calls: string[] = [];
  let cur = { notify_ticket_by_mail: false, notify_answer_by_mail: true, remind_deadline_by_mail: true, reminders: { exam: true, class_session: false, other: true }, version: 1, ...start };
  await page.route("**/api/v1/me/settings", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    if (req.method() === "PUT") {
      calls.push(req.postData() ?? "");
      cur = { ...cur, ...JSON.parse(req.postData() ?? "{}"), version: cur.version + 1 };
    }
    return r.fulfill(json(cur));
  });
  return calls;
}

test("mail settings: giảng viên thấy Mail báo ticket mới (tắt), bật lưu lạc quan không toast; không thấy công tắc của sinh viên", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const calls = await settingsApi(page, {});
  await page.goto("/settings");
  const sw = page.getByRole("switch", { name: "Mail báo ticket mới" });
  await expect(sw).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Mail khi giảng viên trả lời" })).toHaveCount(0);
  await sw.click();
  await expect(sw).toBeChecked();
  await expect.poll(() => calls.length).toBe(1);
  expect(JSON.parse(calls[0])).toEqual({ notify_ticket_by_mail: true, version: 1 });
  await expect(page.getByRole("status").filter({ hasText: /thành công|đã lưu/i })).toHaveCount(0);
});

test("mail settings student: sinh viên thấy Mail khi giảng viên trả lời (bật), không thấy công tắc ticket mới", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  const calls = await settingsApi(page, {});
  await page.goto("/settings");
  const sw = page.getByRole("switch", { name: "Mail khi giảng viên trả lời" });
  await expect(sw).toBeChecked();
  await expect(page.getByRole("switch", { name: "Mail báo ticket mới" })).toHaveCount(0);
  await sw.click();
  await expect(sw).not.toBeChecked();
  await expect.poll(() => calls.length).toBe(1);
  expect(JSON.parse(calls[0])).toEqual({ notify_answer_by_mail: false, version: 1 });
});

test("observability failed mail: Admin thấy thư đã che, ẩn khối khi rỗng, thử lại khi lỗi; giảng viên không thấy khối", async ({ page, context }) => {
  await asDemo(context, "admin");
  const mail = { id: "m1", template: "escalation_answered", to_masked: "n***@example.test", attempts: 4, last_error: "smtp_temporary", updated_at: new Date(Date.now() - 3 * 3600_000).toISOString() };
  const endpoint = "/api/v1/admin/observability/failed-mail";
  let rows = [mail];
  let fail = false;
  await page.route(`**${endpoint}**`, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    if (fail) return r.fulfill(json({ code: "INTERNAL" }, 500));
    return r.fulfill(json({ items: rows, next_cursor: null }));
  });
  const waitForMail = () => page.waitForResponse((r) => new URL(r.url()).pathname === endpoint && r.request().method() === "GET");
  await page.goto("/observability");
  const title = page.getByRole("heading", { name: "Thư chưa gửi được" });
  const sec = page.locator("section", { has: title }).first();
  await expect(sec).toContainText("Trả lời của giảng viên");
  await expect(sec).toContainText("n***@example.test");
  await expect(sec).toContainText("smtp_temporary");
  expect(await sec.innerText()).not.toMatch(/nguyen|payload|CANARY/i);

  // P-11-302: không chấm trạng thái pending là ẩn khối sau một GET thành công.
  rows = [];
  const [empty] = await Promise.all([waitForMail(), page.reload()]);
  expect(empty.status()).toBe(200);
  expect(await empty.json()).toEqual({ items: [], next_cursor: null });
  await expect(page.getByRole("heading", { name: "24 giờ qua" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(title).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Danh sách thư lỗi" })).toHaveCount(0);
  await expect(page.getByText("Không có thư lỗi")).toHaveCount(0);
  await expect(page.getByText(mail.to_masked, { exact: true })).toHaveCount(0);

  fail = true;
  const [failed] = await Promise.all([waitForMail(), page.reload()]);
  expect(failed.status()).toBe(500);
  await expect(sec.getByRole("alert")).toContainText("Có lỗi xảy ra.");
  fail = false;
  rows = [mail];
  const [retried] = await Promise.all([waitForMail(), sec.getByRole("button", { name: "Thử lại", exact: true }).click()]);
  expect(retried.status()).toBe(200);
  await expect(sec).toContainText(mail.to_masked);
  await expect(sec.getByRole("alert")).toHaveCount(0);

  await context.clearCookies();
  await asDemo(context, "teacher");
  await page.route("**/api/v1/courses/*/observability/summary", (r) => r.request().method() === "OPTIONS"
    ? r.fulfill({ status: 204, headers: json({}).headers })
    : r.fulfill(json({ requests: 0 })));
  await page.goto("/observability");
  await expect(page.getByText("Chưa có yêu cầu AI nào", { exact: true })).toBeVisible();
  await expect(page.getByText("Thư chưa gửi được")).toHaveCount(0);
});

// --- US-P4-05: sinh viên thấy trạng thái, Hỏi tiếp / Đã rõ; giảng viên lưu thành tri thức ---

const staffMsg = (id: string, ticketId: string, status: string, over: Record<string, unknown> = {}) =>
  msg({
    id, content: `Em xem lại bài 3 nhé (${status}).`, citations: [], low_confidence: false,
    blocks: [{ kind: "ticket", data: { ticket_id: ticketId, answered_by: { full_name: "Nguyễn Thị Hoa", role: "TEACHER" } } }],
    ticket: { id: ticketId, status, created_at: "2026-10-11T02:00:00Z", answered_at: "2026-10-11T03:00:00Z" }, ...over,
  });

async function studentChat(page: Page, items: () => unknown[], extra: NonNullable<Parameters<typeof chatApi>[1]> = {}) {
  await page.route("**/api/v1/notifications/read", (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: json({}).headers }) : r.fulfill(json({ updated: 0 }))));
  return chatApi(page, {
    "GET /chat/sessions": json({ items: [{ id: SID, title: "Câu hỏi", last_message_at: "2026-10-11T02:00:00Z", document_id: null }], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: items(), next_cursor: null, open_tickets: 0 })),
    ...extra,
  });
}

test("student sees ticket status: bốn trạng thái đúng chữ, không có từ kỹ thuật, ANSWERED có Hỏi tiếp + Đã rõ", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  await studentChat(page, () => [
    msg({ id: "a4", content: "Câu trả lời AI bốn.", citations: [], ticket: { id: "t4", status: "OPEN", created_at: ago(5_000) } }),
    msg({ id: "a3", content: "Câu trả lời AI ba.", citations: [], ticket: { id: "t3", status: "CLAIMED", created_at: ago(3 * 3600_000) } }),
    staffMsg("s2", "t2", "ANSWERED"),
    staffMsg("s1", "t1", "CLOSED"),
  ]);
  await page.goto(`/chat?session=${SID}`);
  const thread = page.locator("[data-part=chat-thread]");
  const status = thread.locator("[data-part=ticket-status]");
  await expect(status.nth(0)).toHaveText("Giảng viên đã nhận · đã chờ 3 giờ");
  await expect(status.nth(1)).toHaveText("Đang chờ giảng viên · vừa gửi");
  const answered = thread.locator("[data-part=staff-answer]", { hasText: "(ANSWERED)" });
  await expect(answered).toContainText("Giảng viên · Nguyễn Thị Hoa");
  await expect(answered.getByRole("button", { name: "Hỏi tiếp" })).toBeVisible();
  await expect(answered.getByRole("button", { name: "Đã rõ" })).toBeVisible();
  const closed = thread.locator("[data-part=staff-answer]", { hasText: "(CLOSED)" });
  await expect(closed).toContainText("Đã đóng");
  await expect(closed.getByRole("button", { name: "Hỏi tiếp" })).toBeVisible();
  await expect(closed.getByRole("button", { name: "Đã rõ" })).toHaveCount(0);
  expect(await thread.innerText()).not.toMatch(/ticket|SLA|0[.,]\d\d/i);
});

test("student followup: Hỏi tiếp gửi một lần với mã tin, nháp còn khi lỗi, rồi hiện Đang chờ giảng viên", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  let status = "ANSWERED";
  let posts = 0;
  const calls = await studentChat(
    page,
    () => [staffMsg("s2", "t2", status)],
    {
      "POST /chat/tickets/t2/followup": (r) => {
        posts++;
        if (posts === 1) return r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500));
        status = "OPEN";
        return r.fulfill(json({ ticket: { id: "t2", status: "OPEN", created_at: "2026-10-11T02:00:00Z" } }));
      },
    },
  );
  await page.goto(`/chat?session=${SID}`);
  const row = page.locator("[data-part=staff-answer]");
  await row.getByRole("button", { name: "Hỏi tiếp" }).click();
  await row.getByRole("textbox", { name: "Hỏi tiếp" }).fill("Em vẫn chưa hiểu phần 2.");
  await row.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(row.getByRole("button", { name: "Thử lại" })).toBeVisible();
  await expect(row.getByRole("textbox", { name: "Hỏi tiếp" })).toHaveValue("Em vẫn chưa hiểu phần 2."); // không mất chữ
  await row.getByRole("button", { name: "Thử lại" }).click();
  await expect(row.locator("[data-part=ticket-status]")).toContainText("Đang chờ giảng viên");
  const sent = calls.filter((c) => c.path.endsWith("/followup"));
  expect(sent).toHaveLength(2);
  const [a, b] = sent.map((c) => JSON.parse(c.body) as { content: string; client_msg_id: string });
  expect(a.content).toBe("Em vẫn chưa hiểu phần 2.");
  expect(b.client_msg_id).toBe(a.client_msg_id); // thử lại dùng lại mã tin: máy chủ không thêm tin thứ hai
});

test("student confirm: Đã rõ đóng ngay không hộp thoại, dòng Đã đóng · Hoàn tác, Hoàn tác gọi confirm/undo", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  let status = "ANSWERED";
  const calls = await studentChat(
    page,
    () => [staffMsg("s2", "t2", status)],
    {
      "POST /chat/tickets/t2/confirm": (r) => {
        status = "CLOSED";
        return r.fulfill(json({ ticket: { id: "t2", status, created_at: "2026-10-11T02:00:00Z" } }));
      },
      "POST /chat/tickets/t2/confirm/undo": (r) => {
        status = "ANSWERED";
        return r.fulfill(json({ ticket: { id: "t2", status, created_at: "2026-10-11T02:00:00Z" } }));
      },
    },
  );
  await page.goto(`/chat?session=${SID}`);
  const row = page.locator("[data-part=staff-answer]");
  await row.getByRole("button", { name: "Đã rõ" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const undo = row.locator("[data-part=undo-line]");
  await expect(undo).toContainText("Đã đóng");
  await undo.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(row.getByRole("button", { name: "Đã rõ" })).toBeVisible();
  expect(calls.filter((c) => c.path.endsWith("/confirm")).length).toBe(1);
  expect(calls.filter((c) => c.path.endsWith("/confirm/undo")).length).toBe(1);
});

test("knowledge save: xem trước đã che → sửa → Lưu; Chưa nạp có Thử lại; Gỡ trả về nút ban đầu; câu hỏi riêng bị chặn", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const answeredT = () => ticket({ status: "ANSWERED", answered_by: { id: SUB, full_name: "Giảng Viên Thử" }, version: 3 });
  await inboxApi(page);
  let knowledge: Record<string, unknown> | undefined;
  let personal = false;
  const posts: Array<Record<string, unknown>> = [];
  let deletes = 0;
  await page.route("**/api/v1/courses/*/tickets/*/knowledge-preview", (r) =>
    r.request().method() === "OPTIONS"
      ? r.fulfill({ status: 204, headers: json({}).headers })
      : r.fulfill(json({ question: "[đã ẩn] hỏi điểm chuyên cần?", answer: "Chào [đã ẩn], tính theo quy chế.", personal })),
  );
  await page.route("**/api/v1/courses/*/tickets/*/knowledge", (r) => {
    const m = r.request().method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: json({}).headers });
    if (m === "DELETE") {
      deletes++;
      knowledge = undefined;
      return r.fulfill({ status: 204, headers: json({}).headers });
    }
    const b = JSON.parse(r.request().postData() ?? "{}") as Record<string, unknown>;
    posts.push(b);
    knowledge = { saved: true, loaded: posts.length > 1, question: b.question, answer: b.answer };
    return r.fulfill(json(knowledge, posts.length > 1 ? 200 : 201));
  });
  await page.route("**/api/v1/courses/*/tickets/*", (r) => {
    const req = r.request();
    if (req.method() !== "GET" || /knowledge/.test(req.url())) return r.fallback();
    return r.fulfill(json({ ...detail(answeredT()), knowledge }));
  });
  await page.goto("/inbox");
  const box = page.locator("[data-part=knowledge]");
  await box.getByRole("button", { name: "Lưu thành tri thức" }).click();
  const q = box.getByRole("textbox", { name: "Câu hỏi" });
  await expect(q).toHaveValue("[đã ẩn] hỏi điểm chuyên cần?");
  await q.fill("Điểm chuyên cần tính thế nào?");
  await box.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(box.getByText("Chưa nạp vào tri thức")).toBeVisible();
  expect(posts[0]).toEqual({ question: "Điểm chuyên cần tính thế nào?", answer: "Chào [đã ẩn], tính theo quy chế." });
  await box.getByRole("button", { name: "Thử lại" }).click();
  await expect(box.getByText("Đã lưu", { exact: true })).toBeVisible();
  expect(posts[1]).toEqual(posts[0]); // Thử lại lưu đúng bản đã lưu, không mất chữ đã sửa
  const remove = box.getByRole("button", { name: "Gỡ", exact: true });
  expect(await remove.evaluate(e => {
    const s = getComputedStyle(e);
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = s.getPropertyValue("--ep-red").trim();
    const red = c.fillStyle;
    c.fillStyle = s.color;
    return c.fillStyle === red;
  })).toBe(true);
  await remove.click();
  await expect(box.getByRole("button", { name: "Lưu thành tri thức" })).toBeVisible();
  expect(deletes).toBe(1);
  personal = true;
  await box.getByRole("button", { name: "Lưu thành tri thức" }).click();
  await expect(box.getByText("Câu hỏi riêng tư, không lưu được.")).toBeVisible();
  await expect(box.getByRole("textbox")).toHaveCount(0);
});

// --- QC vòng 2 US-P4-03: người thua lượt nhận, tooltip phím ---

test("inbox claim lost: người thua (409) thấy 'đã nhận lúc HH:MM' và chi tiết không biến mất dù phiếu rời bộ lọc Đang chờ", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const api = await inboxApi(page);
  const claimedAt = "2026-10-11T03:07:00Z"; // 10:07 giờ Việt Nam
  await page.route("**/api/v1/courses/*/tickets**", async (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === "POST" && path.endsWith("/claim")) {
      api.state.t = ticket({ status: "CLAIMED", claimed_by: { id: "other", full_name: "Cô Hoa" }, version: 2 });
      return r.fulfill(json({ code: "TICKET_ALREADY_CLAIMED", message: "m", trace_id: "b".repeat(32), details: { claimed_by: { id: "other", full_name: "Cô Hoa" }, claimed_at: claimedAt } }, 409));
    }
    if (req.method() === "GET" && path.endsWith("/tickets") && api.state.t.status !== "OPEN") return r.fulfill(json({ items: [], next_cursor: null })); // bộ lọc Đang chờ không còn phiếu này
    return r.fallback();
  });
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  await expect(pane.getByText("Cô Hoa đã nhận lúc 10:07.")).toBeVisible();
  await expect(pane.getByText("Điểm chuyên cần tính thế nào?")).toBeVisible();
  await expect(pane.getByRole("textbox")).toHaveCount(0);
  await expect(page.locator("[data-part=inbox-list]").getByText("Sinh Viên Thử")).toHaveCount(0);
});

test("inbox claim won: nhận xong phiếu rời Đang chờ vẫn còn ô soạn; nút Gửi trả lời có tooltip phím", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const api = await inboxApi(page);
  await page.route("**/api/v1/courses/*/tickets**", (r) => {
    const req = r.request();
    if (req.method() === "GET" && new URL(req.url()).pathname.endsWith("/tickets") && api.state.t.status !== "OPEN") return r.fulfill(json({ items: [], next_cursor: null }));
    return r.fallback();
  });
  await page.goto("/inbox");
  const pane = page.locator("[data-part=inbox-detail]");
  await pane.getByRole("button", { name: "Nhận", exact: true }).click();
  const box = pane.getByRole("textbox", { name: "Câu trả lời gửi sinh viên" });
  await expect(box).toBeVisible();
  await expect(pane.getByRole("button", { name: "Gửi trả lời" })).toHaveAttribute("title", "⌘↵ · Ctrl+↵");
});

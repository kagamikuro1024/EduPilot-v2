import { expect, test } from "@playwright/test";
import { A1, A2, j, studentApi, studentItem } from "./support/assignment-fixtures";
import { COURSE } from "./support/cal-fixtures";
import { asDemo, asJwt } from "./support/session";

// P-11-14 / US-P7-03 AC11: `/assignments` của sinh viên — ba nhóm, một hành động mỗi hàng; mục điều hướng «Bài tập».
const A3 = "00000000-0000-7000-8000-0000000a0003";
const A4 = "00000000-0000-7000-8000-0000000a0004";
const items = () => [
  studentItem({ id: A2, title: "Bài tập 04 · Mã độc", due_at: "2026-12-01T07:00:00.000Z" }),
  studentItem({ id: A1, title: "Bài tập 03 · Phân tích nhật ký", due_at: "2026-11-20T07:00:00.000Z" }),
  studentItem({ id: A3, title: "Bài tập 02 · Mật mã", my: { state: "SUBMITTED", late_days: 1, submitted_at: "2026-10-23T01:10:00.000Z" } }),
  studentItem({ id: A4, title: "Bài tập 01 · Mạng", my: { state: "GRADED", late_days: 0, submitted_at: "2026-10-10T01:10:00.000Z" } }),
];

// P-11-339: giữ nhóm, thứ tự, trạng thái và đích; chỉ bài gần hạn nhất còn mở có CTA.
test("danh sách: ba nhóm theo trạng thái, hạn gần nhất trước, hết hạn vẫn mở chi tiết", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T07:00:00Z"));
  await asDemo(context, "student", { expIn: 366 * 86400 });
  await studentApi(page, { items: items() });
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { level: 1, name: "Bài tập" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Cần nộp", "Đã nộp, chờ điểm", "Đã có điểm"]);
  const rows = page.locator("[data-part=assignment-row]");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Bài tập 03"); // hạn 20/11 trước 01/12
  await expect(rows.nth(1)).toContainText("Bài tập 04");
  await expect(rows.nth(0)).toContainText("Quá hạn");
  await expect(rows.nth(2)).toContainText("Nộp muộn 1 ngày");
  await expect(rows.nth(3)).toContainText("Đã có điểm");
  for (const a of items()) {
    const row = rows.filter({ has: page.getByRole("link", { name: a.title, exact: true }) });
    await expect(row.getByRole("link")).toHaveCount(1);
    await expect(row.getByRole("link", { name: a.title, exact: true })).toHaveAttribute("href", `/assignments/${a.id}?course=${COURSE}`);
  }
  await expect(page.getByRole("main").locator('[data-variant="primary"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(page.locator("main")).not.toContainText(/nháp|AI|cờ|rubric/i);
});

test("S11-1: một CTA theo hạn, đồng hạn chọn hàng trước, không tải lại khi qua hạn hoặc hiện tab", async ({ page, context }) => {
  const start = new Date("2026-11-20T06:58:00Z");
  await page.clock.install({ time: start });
  await asDemo(context, "student", { expIn: 366 * 86400 });
  const [, first, submitted] = items();
  const due = Date.parse(first.due_at);
  const nextDue = due + 60_000;
  let gets = 0;
  await studentApi(page, { items: [
    first, studentItem({ id: A2, title: "Bài khác cùng hạn", due_at: first.due_at }),
    submitted, studentItem({ id: A4, title: "Bài có hạn kế tiếp", due_at: new Date(nextDue).toISOString() }),
  ] });
  page.on("request", (r) => { if (r.method() === "GET" && /\/courses\/[^/]+\/assignments$/.test(new URL(r.url()).pathname)) gets++; });
  await page.goto("/assignments");
  const main = page.getByRole("main");
  const cta = main.getByRole("link", { name: "Nộp bài", exact: true });
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500));
  await page.clock.fastForward(due - await page.evaluate(() => Date.now()));
  await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await page.clock.runFor(1);
  await expect(cta).toHaveAttribute("href", `/assignments/${A4}?course=${COURSE}`);
  await expect(main.getByRole("link", { name: first.title })).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  // Nhảy đồng hồ không chạy timer: chỉ sự kiện tab hiện lại mới được cập nhật CTA.
  await page.clock.setSystemTime(new Date(nextDue + 1));
  await expect(cta).toHaveCount(1);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(cta).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Bài có hạn kế tiếp" })).toBeVisible();
  expect(gets).toBe(1);
});

test("danh sách: nhóm trống không hiện; không có bài thì «Chưa có bài tập» và không nút", async ({ page, context }) => {
  await asDemo(context, "student");
  await studentApi(page, { items: [studentItem({ my: { state: "GRADED", late_days: 0, submitted_at: "2026-10-10T01:10:00.000Z" } })] });
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Đã có điểm"]);
  const empty = await context.newPage();
  await studentApi(empty, { items: [] });
  await empty.goto("/assignments");
  await expect(empty.getByText("Chưa có bài tập")).toBeVisible();
  await expect(empty.locator("main").getByRole("button")).toHaveCount(0);
  await expect(empty.locator("main").getByRole("link")).toHaveCount(0);
});

test("điều hướng: «Bài tập» đứng giữa «Hỏi đáp công khai» và «Luyện đề» (desktop); điện thoại: đầu «Thêm»", async ({ page, context }, info) => {
  await asDemo(context, "student");
  await studentApi(page, { items: items() });
  await page.goto("/assignments");
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Thêm" }).click();
    const links = page.getByRole("dialog").getByRole("link");
    await expect(links.first()).toHaveText(/Bài tập/);
    return;
  }
  await expect(page.locator("#sidebar-nav").getByRole("link", { name: "Bài tập" })).toBeVisible();
  const names = await page.locator("#sidebar-nav").getByRole("link").allInnerTexts();
  const i = names.findIndex((n) => n.includes("Bài tập"));
  expect(i).toBeGreaterThan(0);
  expect(names[i - 1]).toContain("Hỏi đáp");
  expect(names[i + 1]).toContain("Luyện đề");
});

const e = (status: number, code: string) => j({ code, message: code, trace_id: "t" }, status);
const classB = "00000000-0000-7000-8000-00000000c002";
const scopedAssignments = new Map([
  [COURSE, studentItem({ id: A1, title: "Bài chỉ có ở lớp A" })],
  [classB, studentItem({ id: A2, title: "Bài chỉ có ở lớp B" })],
]);
const myClasses = [COURSE, classB].map((id, i) => ({
  course: { id, class_code: `KC10${i + 6}`, subject_code: "KC", name: `Lớp ${i ? "B" : "A"} thật`, semester: "2026-2027-HK1", status: "ACTIVE" },
  role_in_course: "STUDENT", enrollment_status: "ACTIVE",
}));

test("Bài tập: giữ yêu cầu tải lớp, lỗi 503, thử lại rồi chỉ đọc bài của lớp hợp lệ", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  let down = true;
  let courseCalls = 0;
  await asJwt(page, "STUDENT");
  await page.route("**/api/v1/me/courses**", async (r) => {
    courseCalls++;
    requested.resolve();
    await held.promise;
    return r.fulfill(down ? e(503, "NOT_READY") : j({ items: myClasses.slice(0, 1), next_cursor: null }));
  });
  const calls: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", (r) => {
    const classId = new URL(r.request().url()).pathname.split("/")[4];
    calls.push(classId);
    return r.fulfill(classId === COURSE ? j({ items: [scopedAssignments.get(COURSE)], next_cursor: null }) : e(404, "NOT_FOUND"));
  });
  await page.goto("/assignments");
  await requested.promise;
  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { name: "Bài tập", level: 1 });
  const empty = main.getByText(/^(Chưa có bài tập|Chưa có lớp nào|Bạn chưa vào lớp nào)$/);
  try {
    await expect(heading).toBeVisible();
    await expect(main.getByRole("group", { name: "Đang tải danh sách lớp" })).toBeVisible();
    await expect(empty).toHaveCount(0);
    expect(calls).toEqual([]);
    await info.attach("Đang tải lớp", { body: await main.screenshot({ animations: "disabled" }), contentType: "image/png" });
  } finally {
    held.resolve();
  }
  const retry = main.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(heading).toBeVisible();
  await expect(empty).toHaveCount(0);
  expect(calls).toEqual([]);
  const beforeRetry = courseCalls;
  down = false;
  await retry.click();
  await expect(main.getByText("Bài chỉ có ở lớp A")).toBeVisible();
  expect(courseCalls).toBeGreaterThan(beforeRetry);
  expect(calls).toEqual([COURSE]);
});

test("Bài tập: chọn lớp A → B, tải lại vẫn chỉ thấy bài của B", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  await asJwt(page, "STUDENT");
  await page.route("**/api/v1/me/courses**", (r) => r.fulfill(j({ items: myClasses, next_cursor: null })));
  const calls: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", (r) => {
    const classId = new URL(r.request().url()).pathname.split("/")[4];
    calls.push(classId);
    const item = scopedAssignments.get(classId);
    return r.fulfill(item ? j({ items: [item], next_cursor: null }) : e(404, "NOT_FOUND"));
  });
  await page.goto(`/assignments?course=${COURSE}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Bài chỉ có ở lớp A")).toBeVisible();
  await page.getByRole("button", { name: /^Chọn lớp, đang xem KC106/ }).click();
  await expect(page.getByRole("menuitem", { name: "Tất cả lớp của tôi" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: /Lớp B thật/ }).click();
  await expect(main.getByText("Bài chỉ có ở lớp B")).toBeVisible();
  await expect(main.getByText("Bài chỉ có ở lớp A")).toHaveCount(0);
  expect(calls).toEqual([COURSE, classB]);

  calls.length = 0;
  await page.reload();
  await expect(main.getByText("Bài chỉ có ở lớp B")).toBeVisible();
  await expect(main.getByText("Bài chỉ có ở lớp A")).toHaveCount(0);
  expect(calls).toEqual([classB]);
});

test("S11-1: cùng sinh viên, lớp lưu trữ còn hạn chỉ có link; lớp hoạt động có một CTA", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-11-01T07:00:00Z"));
  await asJwt(page, "STUDENT", { expIn: 366 * 86400 });
  await page.route("**/api/v1/me/courses**", (r) => r.fulfill(j({
    items: [myClasses[0], { ...myClasses[1], course: { ...myClasses[1].course, status: "ARCHIVED" } }],
    next_cursor: null,
  })));
  const calls: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", (r) => {
    const classId = new URL(r.request().url()).pathname.split("/")[4];
    calls.push(classId);
    const item = scopedAssignments.get(classId);
    return r.fulfill(item ? j({ items: [{ ...item, due_at: "2026-11-20T07:00:00Z" }], next_cursor: null }) : e(404, "NOT_FOUND"));
  });
  const main = page.getByRole("main");
  const cta = main.getByRole("link", { name: "Nộp bài", exact: true });
  await page.goto(`/assignments?course=${classB}`);
  await expect(main.getByRole("link", { name: "Bài chỉ có ở lớp B" })).toHaveAttribute("href", `/assignments/${A2}?course=${classB}`);
  await expect(main.getByText("Chưa nộp")).toBeVisible();
  await expect(cta).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Bài chỉ có ở lớp A" })).toHaveCount(0);
  expect(calls).toEqual([classB]);

  await page.getByRole("button", { name: /^Chọn lớp, đang xem KC107/ }).click();
  await page.getByRole("menuitem", { name: /Lớp A thật/ }).click();
  await expect(main.getByRole("link", { name: "Bài chỉ có ở lớp A" })).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await expect(main.getByRole("link", { name: "Bài chỉ có ở lớp B" })).toHaveCount(0);
  expect(calls).toEqual([classB, COURSE]);
});

for (const withFirst of [true, false]) test(`P-11-342: tải theo cursor, ${withFirst ? "đổi CTA sang hạn gần hơn ở trang 2 sau khi thử lại" : "chỉ trang 2 có bài hợp lệ"}`, async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-11-20T06:58:00Z") });
  await asDemo(context, "student", { expIn: 366 * 86400 });
  const first = studentItem({ id: A1, title: "Bài hạn sau ở trang đầu", due_at: "2026-11-20T07:01:00Z" });
  const nearest = studentItem({ id: A2, title: "Bài hạn sớm ở trang hai", due_at: "2026-11-20T07:00:00Z" });
  const done = Array.from({ length: 50 - Number(withFirst) }, (_, i) => studentItem({
    id: `00000000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`,
    title: `Bài đã chấm ${i + 1}`,
    my: { state: "GRADED", late_days: 0, submitted_at: "2026-11-19T00:00:00Z" },
  }));
  const items = withFirst ? [first, ...done] : done;
  const cursor = "trang+2/opaque";
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const calls: Array<[string | null, string | null]> = [];
  await studentApi(page, { items: [] });
  await page.route(`**/api/v1/courses/${COURSE}/assignments?**`, async (r) => {
    const q = new URL(r.request().url()).searchParams;
    const at = q.get("cursor");
    calls.push([at, q.get("limit")]);
    if (at === null) return r.fulfill(j({ items, next_cursor: cursor }));
    if (at !== cursor) return r.fulfill(e(422, "INVALID_CURSOR"));
    if (withFirst && calls.length === 2) {
      requested.resolve();
      await held.promise;
      return r.fulfill(e(500, "INTERNAL"));
    }
    return r.fulfill(j({ items: [done.at(-1), nearest], next_cursor: null }));
  });
  await page.goto("/assignments");
  const main = page.getByRole("main");
  const cta = main.getByRole("link", { name: "Nộp bài", exact: true });
  const rows = main.locator("[data-part=assignment-row]");
  const more = main.getByRole("button", { name: "Tải thêm", exact: true });
  await expect(rows).toHaveCount(50);
  await expect(cta).toHaveCount(Number(withFirst));
  if (withFirst) await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await expect(more).toHaveAttribute("data-variant", "secondary");
  expect(calls).toEqual([[null, "50"]]);

  await more.click();
  if (withFirst) {
    await requested.promise;
    try { await expect(more).toBeDisabled(); }
    finally { held.resolve(); }
    await expect(main.getByRole("alert")).toHaveText("Chưa tải được");
    await expect(rows).toHaveCount(50);
    await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
    await main.getByRole("button", { name: "Thử lại", exact: true }).click();
  }
  await expect(rows).toHaveCount(51);
  await expect(main.getByRole("link", { name: done.at(-1)!.title, exact: true })).toHaveCount(1);
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", `/assignments/${A2}?course=${COURSE}`);
  await expect(more).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Thử lại", exact: true })).toHaveCount(0);

  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500));
  await page.clock.fastForward(Date.parse(nearest.due_at) - await page.evaluate(() => Date.now()));
  await expect(cta).toHaveAttribute("href", `/assignments/${A2}?course=${COURSE}`);
  await page.clock.runFor(1);
  await expect(cta).toHaveCount(Number(withFirst));
  if (withFirst) await expect(cta).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await page.clock.setSystemTime(new Date(Date.parse(first.due_at) + 1));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(cta).toHaveCount(0);
  await expect(main.getByRole("link", { name: nearest.title, exact: true })).toHaveAttribute("href", `/assignments/${A2}?course=${COURSE}`);
  expect(calls).toEqual(withFirst ? [[null, "50"], [cursor, "50"], [cursor, "50"]] : [[null, "50"], [cursor, "50"]]);
});

test("L28: mở thẳng /assignments khi chưa có lớp, không đọc bài lớp", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  await asJwt(page, "STUDENT");
  await page.route("**/api/v1/me/courses**", (r) => r.fulfill(j({ items: [], next_cursor: null })));
  const calls: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", (r) => {
    calls.push(r.request().url());
    return r.fulfill(e(403, "FORBIDDEN"));
  });
  await page.goto("/assignments");
  await expect(page.getByText("Bạn chưa vào lớp nào")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: /Tham gia lớp/ })).toHaveAttribute("href", "/join");
  await expect(page).toHaveURL(/\/assignments$/);
  expect(calls).toEqual([]);
});

test("L28: GET A về sau khi đã chọn B không thay danh sách B", async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === "mobile" ? 375 : 1440, height: 900 });
  await asJwt(page, "STUDENT");
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  await page.route("**/api/v1/me/courses**", (r) => r.fulfill(j({ items: myClasses, next_cursor: null })));
  const calls: string[] = [];
  await page.route("**/api/v1/courses/*/assignments**", async (r) => {
    const id = new URL(r.request().url()).pathname.split("/")[4];
    calls.push(id);
    if (id === COURSE) {
      requested.resolve();
      await held.promise;
      try { await r.fulfill(j({ items: [scopedAssignments.get(COURSE)], next_cursor: null })); }
      finally { sent.resolve(); }
      return;
    }
    return r.fulfill(j({ items: [scopedAssignments.get(id)], next_cursor: null }));
  });
  await page.goto(`/assignments?course=${COURSE}`);
  await requested.promise;
  try {
    await page.getByRole("button", { name: /^Chọn lớp, đang xem KC106/ }).click();
    await page.getByRole("menuitem", { name: /Lớp B thật/ }).click();
    await expect(page.getByRole("link", { name: "Bài chỉ có ở lớp B" })).toHaveAttribute("href", `/assignments/${A2}?course=${classB}`);
  } finally {
    held.resolve();
  }
  await sent.promise;
  await expect(page.getByRole("link", { name: "Bài chỉ có ở lớp B" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bài chỉ có ở lớp A" })).toHaveCount(0);
  expect(calls).toEqual([COURSE, classB]);
});

test("Staff mở /assignments: màn chặn, không gọi API bài tập", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/v1/") && /\/assignments(\?|$)/.test(new URL(r.url()).pathname) && calls.push(r.url()));
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
  expect(calls).toEqual([]);
});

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

test("danh sách: ba nhóm theo trạng thái, hạn gần nhất trước, một hành động mỗi hàng", async ({ page, context }) => {
  await asDemo(context, "student");
  await studentApi(page, { items: items() });
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { level: 1, name: "Bài tập" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Cần nộp", "Đã nộp, chờ điểm", "Đã có điểm"]);
  const rows = page.locator("[data-part=assignment-row]");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Bài tập 03"); // hạn 20/11 trước 01/12
  await expect(rows.nth(1)).toContainText("Bài tập 04");
  await expect(rows.nth(0).getByRole("link", { name: "Nộp bài" })).toHaveAttribute("href", `/assignments/${A1}?course=${COURSE}`);
  await expect(rows.nth(2)).toContainText("Nộp muộn 1 ngày");
  await expect(rows.nth(2).getByRole("link", { name: "Nộp lại" })).toBeVisible();
  await expect(rows.nth(3).getByRole("link", { name: "Xem" })).toBeVisible();
  for (const r of await rows.all()) await expect(r.getByRole("link", { name: /^(Nộp bài|Nộp lại|Xem)$/ })).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/nháp|AI|cờ|rubric/i);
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

test("Staff mở /assignments: màn chặn, không gọi API bài tập", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/v1/") && /\/assignments(\?|$)/.test(new URL(r.url()).pathname) && calls.push(r.url()));
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
  expect(calls).toEqual([]);
});

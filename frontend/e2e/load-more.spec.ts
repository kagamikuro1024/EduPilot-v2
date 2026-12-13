import { expect, test, type Page, type Route } from "@playwright/test";
import { COURSE, json } from "./support/cal-fixtures";
import { gradebookApi } from "./support/gradebook-fixtures";
import { defaultRows, gradingApi } from "./support/assignment-fixtures";
import { asDemo } from "./support/session";

// L25: bảng không ảo hoá phân trang con trỏ phải có lối tải hết. Máy chủ giả cắt trang theo `limit` / `cursor` như gateway thật; trang sau lặp lại dòng cuối của trang trước để bắt lỗi trùng.
const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const no = (n: number) => String(n).padStart(3, "0");
const down = { status: 500 /* 503 thì apiClient tự thử lại GET */, contentType: "application/json", headers: {}, body: JSON.stringify({ code: "INTERNAL", message: "m", trace_id: "a".repeat(32) }) };

function pages(all: unknown[], extra: Record<string, unknown> = {}, { failOnce = false, overlap = 1 } = {}) {
  let failed = !failOnce;
  return (r: Route) => {
    const u = new URL(r.request().url()).searchParams;
    const limit = Number(u.get("limit") ?? 30);
    const at = Number(u.get("cursor") ?? 0);
    const ok = json({});
    if (at > 0 && !failed) { failed = true; return r.fulfill({ ...ok, ...down, headers: ok.headers }); }
    const end = at + limit;
    return r.fulfill(json({ items: all.slice(Math.max(0, at - overlap), end), next_cursor: end < all.length ? String(end) : null, ...extra }));
  };
}

const more = (page: Page) => page.locator("[data-part=load-more]").getByRole("button");

/** Bấm «Tải thêm» tới hết, rồi khẳng định đủ `n` dòng, không trùng, không còn nút. */
async function loadAll(page: Page, table: string, n: number, clicks: number) {
  const rows = page.getByRole("table", { name: table }).locator("tbody tr");
  for (let i = 0; i < clicks; i++) {
    const before = await rows.count();
    await more(page).click();
    await expect.poll(() => rows.count()).toBeGreaterThan(before);
  }
  await expect(rows).toHaveCount(n);
  await expect(more(page)).toHaveCount(0);
  const names = (await rows.allInnerTexts()).map((t) => /Dòng (\d{3})/.exec(t)?.[1]);
  expect(new Set(names).size).toBe(n);
  expect(names).not.toContain(undefined);
}

const user = (n: number) => ({ id: id(n), email: `u${n}@sv.example`, full_name: `Dòng ${no(n)}`, role: "STUDENT", status: "ACTIVE", last_login_at: null, version: 1 });
const course = (n: number) => ({ id: id(n), class_code: `9${no(n)}`, subject_code: "INT1006", name: `Dòng ${no(n)}`, semester: "2026-2027-HK1", schedule_note: null, status: "ACTIVE", join_code: "ABCDEFG", join_enabled: true, require_approval: false, teacher: null, assistants: [], students_active: 0, students_pending: 0, version: 1, created_at: "2026-10-03T02:00:00Z" });
const member = (n: number) => ({ user_id: id(n), full_name: `Dòng ${no(n)}`, email: `m${n}@sv.example`, student_code: `B20DC${no(n)}`, role_in_course: "STUDENT", status: "ACTIVE", joined_via: "CODE", warning: null, status_changed_at: "2026-10-03T02:00:00Z" });
const list = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i + 1));

test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop", "bảng dùng chung; đo một lần"); });

for (const [n, clicks] of [[30, 0], [31, 1], [61, 2]] as const) {
  test(`/admin/users ${n} dòng: tải hết, không trùng`, async ({ page, context }) => {
    await asDemo(context, "admin");
    await page.route("**/api/v1/admin/users**", pages(list(n, user)));
    await page.goto("/admin/users");
    await expect(page.getByRole("table").getByText("Dòng 001")).toBeVisible();
    await loadAll(page, "Danh sách người dùng", n, clicks);
  });

  test(`/admin/courses ${n} dòng: tải hết, không trùng; chỉ đếm lớp khi đã tải hết`, async ({ page, context }) => {
    await asDemo(context, "admin");
    await page.route("**/api/v1/admin/courses**", pages(list(n, course)));
    await page.goto("/admin/courses");
    await expect(page.getByRole("table").getByText("Dòng 001")).toBeVisible();
    await expect(page.getByText(/lớp đang chạy/)).toHaveCount(clicks === 0 ? 1 : 0);
    await loadAll(page, "Danh sách lớp học", n, clicks);
    await expect(page.getByText(`${n} lớp đang chạy`)).toBeVisible();
  });

  test(`/class/members ${n} dòng: tải hết, không trùng`, async ({ page, context }) => {
    await asDemo(context, "teacher");
    await page.route(`**/api/v1/courses/${COURSE}/members**`, pages(list(n, member), { counts: { active: n, pending: 0 } }));
    await page.goto("/class/members");
    await expect(page.getByRole("table").getByText("Dòng 001")).toBeVisible();
    await loadAll(page, "Thành viên lớp", n, clicks);
  });
}

test("trang kế hỏng: dòng đã tải còn nguyên, nút «Thử lại» tải tiếp được", async ({ page, context }) => {
  await asDemo(context, "admin");
  await page.route("**/api/v1/admin/users**", pages(list(31, user), {}, { failOnce: true }));
  await page.goto("/admin/users");
  await more(page).click();
  await expect(page.locator("[data-part=load-more]").getByRole("alert")).toHaveText("Chưa tải được trang kế.");
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(30);
  await expect(more(page)).toHaveText("Thử lại");
  await loadAll(page, "Danh sách người dùng", 31, 1);
});

test("bản chốt 61 sinh viên: tải hết ở Lịch sử chốt", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await gradebookApi(page, { locked: true });
  await page.route(`**/api/v1/courses/*/gradebook/snapshots/*`, pages(list(61, (n) => ({ student: { id: id(n), full_name: `Dòng ${no(n)}`, student_code: `B22${no(n)}` }, numeric_grade: "7.50", letter: "B", failed_reason: null })), {}, { overlap: 0 })); // bản chốt bất biến: các trang không bao giờ chồng nhau
  await page.goto("/gradebook");
  await page.getByRole("button", { name: "Thêm hành động" }).click();
  await page.getByRole("menuitem", { name: "Lịch sử chốt" }).click();
  await page.locator("[data-part=snapshot-history]").getByRole("button", { name: /^Bản chốt v1/ }).click();
  await expect(page.getByRole("table").getByText("Dòng 001")).toBeVisible();
  await loadAll(page, "Điểm đã chốt v1", 61, 1);
});

test("hàng chờ chấm ở 375 px: có lối tải trang kế", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asDemo(context, "teacher");
  await gradingApi(page, {});
  const base = defaultRows()[0];
  await page.route("**/api/v1/courses/*/submissions?**", pages(list(61, (n) => ({ ...base, id: id(n) }))));
  await page.goto("/grading?tab=queue");
  const rows = page.locator("[data-part=queue-row]").filter({ visible: true });
  await expect(rows.first()).toBeVisible();
  while (await more(page).count()) { const b = await rows.count(); await more(page).click(); await expect.poll(() => rows.count()).toBeGreaterThan(b); }
  const ids = await rows.evaluateAll((e) => e.map((x) => x.getAttribute("data-submission-id")));
  expect(new Set(ids).size).toBe(61);
});

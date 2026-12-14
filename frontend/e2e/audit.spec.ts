import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./support/env";
import { asJwt } from "./support/session";

const cors = { "Access-Control-Allow-Origin": BASE_URL, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
const json = (status: number, body: unknown) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const row = (i: number, over: object = {}) => ({
  id: `00000000-0000-7000-8000-${String(i).padStart(12, "0")}`, at: `2026-11-14T0${i % 10}:00:00Z`, actor_id: "00000000-0000-7000-8000-0000000000aa", actor_name: "Quản Trị Viên", actor_role: "ADMIN",
  entity: "llm_request", entity_id: "e1", action: "VIEW_DETAIL", course_id: null, trace_id: null, changed_fields: ["reason"], ...over,
});

async function open(page: Page, handler: Parameters<Page["route"]>[1]) {
  await asJwt(page, "ADMIN");
  await page.route("**/api/v1/admin/audit**", handler);
  await page.goto("/admin/audit");
}

test("nhật ký: cột, người / hệ thống, mục đã đổi, «Nhật ký» ở menu, không dòng giải thích (AC10)", async ({ page }, info) => {
  await open(page, (r) => r.fulfill(json(200, { items: [row(1), row(2, { actor_id: null, actor_name: null, actor_role: null, entity: "mail_outbox", action: "DEAD", changed_fields: [] })], next_cursor: null })));
  await expect(page.getByRole("heading", { name: "Nhật ký", level: 1 })).toBeVisible();
  const desktop = info.project.name === "desktop";
  const audit = page.getByRole(desktop ? "table" : "list", { name: /Nhật ký kiểm toán/ });
  if (desktop) {
    for (const h of ["Thời điểm", "Người", "Đối tượng", "Việc", "Mục đã đổi"]) await expect(audit.getByRole("columnheader", { name: h })).toBeVisible();
    await expect(page.locator("[data-part=sidebar]").getByRole("link", { name: "Nhật ký" })).toBeVisible();
  }
  await expect(audit.getByText("Quản Trị Viên · Quản trị")).toBeVisible();
  await expect(audit.getByText("Hệ thống")).toBeVisible();
  await expect(audit.getByText("lý do")).toBeVisible();
  await expect(audit.getByText("Yêu cầu AI")).toBeVisible();
  await expect(audit.getByText("Xem", { exact: desktop })).toBeVisible();
  await expect(audit.locator("code").filter({ hasText: "mail_outbox" })).toBeVisible();
  await expect(audit.locator("code").filter({ hasText: "DEAD" })).toBeVisible();
  await expect(audit.getByRole("button", { name: "Thêm hành động cho Hệ thống" })).toHaveCount(0);
});

test("lọc gửi đúng một entity và đúng actor_id, không gõ mã (AC1, AC10)", async ({ page }, info) => {
  const urls: URLSearchParams[] = [];
  await open(page, (r) => {
    urls.push(new URL(r.request().url()).searchParams);
    return r.fulfill(json(200, { items: [row(1)], next_cursor: null }));
  });
  const audit = page.getByRole(info.project.name === "desktop" ? "table" : "list", { name: /Nhật ký kiểm toán/ });
  await expect(audit).toBeVisible();
  const entity = page.getByLabel("Đối tượng", { exact: true });
  await expect(entity.locator("optgroup")).toHaveCount(11);
  await expect(entity.locator("option").first()).toHaveText("Mọi đối tượng");
  await expect(entity.locator('optgroup[label="Lớp học"] option[value="calendar_event"]')).toHaveText("Sự kiện lịch");
  await expect(entity.locator('optgroup[label="AI"] option[value="grading_regression_cases"]')).toHaveText("Ca kiểm thử hồi quy");
  await entity.selectOption({ label: "Yêu cầu AI" });
  await expect.poll(() => urls.at(-1)?.getAll("entity")).toEqual(["llm_request"]);
  await entity.selectOption({ label: "Bài nộp" });
  await expect.poll(() => urls.at(-1)?.getAll("entity")).toEqual(["submissions"]);
  await entity.selectOption("");
  await expect(page.getByLabel("Người", { exact: true })).toHaveCount(0);
  const menu = audit.getByRole("button", { name: /^Thêm hành động cho Quản Trị Viên/ });
  const bounds = await menu.boundingBox();
  const minSide = info.project.name === "desktop" ? 32 : 44;
  expect(Math.min(bounds?.width ?? 0, bounds?.height ?? 0)).toBeGreaterThanOrEqual(minSide);
  await menu.click();
  await page.getByRole("menuitem", { name: "Chỉ xem người này" }).click();
  await expect.poll(() => urls.at(-1)?.get("actor_id")).toBe("00000000-0000-7000-8000-0000000000aa");
  await expect(page.getByRole("button", { name: "Bỏ lọc người" })).toContainText("Người: Quản Trị Viên");
  await page.getByRole("button", { name: "Bỏ lọc người" }).click();
  await expect(page.getByRole("button", { name: "Bỏ lọc người" })).toHaveCount(0);
  expect(urls.every((u) => u.has("from"))).toBe(true);
});

test("Tải thêm theo con trỏ, giữ mốc và chỉ một nút; lỗi trang sau thử lại (AC10)", async ({ page }) => {
  const requests: URLSearchParams[] = [];
  await open(page, (r) => {
    const query = new URL(r.request().url()).searchParams;
    requests.push(query);
    if (!query.has("cursor")) return r.fulfill(json(200, { items: [row(1), row(2)], next_cursor: "c1" }));
    if (requests.length === 2) return r.fulfill(json(500, { code: "INTERNAL", message: "Lỗi", trace_id: "t" }));
    return r.fulfill(json(200, { items: [row(3, { action: "SECOND_PAGE" })], next_cursor: null }));
  });
  const more = page.getByRole("button", { name: "Tải thêm", exact: true });
  await expect(more).toHaveCount(1);
  await more.click();
  await expect(page.getByText("Chưa tải được", { exact: true })).toBeVisible();
  await expect(page.getByText("lý do").filter({ visible: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("SECOND_PAGE").filter({ visible: true })).toBeVisible();
  expect(requests).toHaveLength(3);
  expect(requests.slice(1).map((q) => [q.get("cursor"), q.get("from")])).toEqual(Array(2).fill(["c1", requests[0].get("from")]));
});

test("S08-7: mỗi bộ lọc A → B → A dùng lại trang cũ cả sát mốc 60 giây", async ({ page }) => {
  const start = Date.parse("2026-12-14T02:00:00Z");
  await page.clock.setFixedTime(start);
  const requests: URLSearchParams[] = [];
  await open(page, (r) => {
    requests.push(new URL(r.request().url()).searchParams);
    return r.fulfill(json(200, { items: [row(1, { action: `S08_fixture_${requests.length}` })], next_cursor: null }));
  });
  const show = (n: number) => expect(page.getByText(`S08_fixture_${n}`, { exact: true }).filter({ visible: true })).toBeVisible();
  await show(1);
  const entity = page.getByLabel("Đối tượng", { exact: true });
  // Đổi đồng hồ qua ranh giới một phút, nhưng tuổi dữ liệu vẫn dưới 60 giây.
  await page.clock.setFixedTime(start + 59_999);
  await page.getByRole("radio", { name: "24 giờ" }).click();
  await show(2);
  await page.getByRole("radio", { name: "7 ngày" }).click();
  await show(1);
  await entity.selectOption("submissions");
  await show(3);
  await entity.selectOption("");
  await show(1);
  await page.getByRole("button", { name: /^Thêm hành động cho Quản Trị Viên/ }).click();
  await page.getByRole("menuitem", { name: "Chỉ xem người này" }).click();
  await show(4);
  await page.getByRole("button", { name: "Bỏ lọc người" }).click();
  await show(1);
  expect(requests.map((r) => [r.get("entity"), r.get("actor_id")])).toEqual([
    [null, null], [null, null], ["submissions", null], [null, "00000000-0000-7000-8000-0000000000aa"],
  ]);
  expect(requests[1].get("from")).toBe(new Date(start + 59_999 - 86_400_000).toISOString());
  await page.clock.setFixedTime(start + 60_001);
  await page.getByRole("radio", { name: "24 giờ" }).click();
  await show(2);
  await page.getByRole("radio", { name: "7 ngày" }).click();
  await show(5);
  expect(requests).toHaveLength(5);
  expect(requests[4].get("from")).toBe(new Date(start + 60_001 - 7 * 86_400_000).toISOString());
});

test("S08-1: mã đầy đủ thắng hậu tố; giữ mã lạ, bỏ version và hiện tối đa bốn mục", async ({ page }, info) => {
  await open(page, (r) => r.fulfill(json(200, { items: [
    row(1, { action: "grading_guidance.edit_approve", entity: "grading_guidance_items", changed_fields: ["title", "version", "status", "unknown_field", "role", "due_at", "closes_at"] }),
    row(2, { action: "other.CREATED", entity: "forum_post", changed_fields: ["version"] }),
    row(3, { action: "x_y", entity: "x_y", changed_fields: [] }),
  ], next_cursor: null })));
  await expect(page.getByText("Sửa rồi duyệt").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/tiêu đề, trạng thái, unknown_field, vai trò \+2/).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("hạn nộp", { exact: true }).filter({ visible: true })).toHaveCount(0);
  const audit = page.getByRole(info.project.name === "desktop" ? "table" : "list", { name: /Nhật ký kiểm toán/ });
  await expect(audit.getByText(/^Thêm(?: · Bài trả lời)?$/)).toBeVisible();
  await expect(page.locator("code").filter({ hasText: "x_y", visible: true })).toHaveCount(2);
});

test("S08-1: cả 53 hậu tố với tiền tố chưa biết, hoa và thường", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "cùng bảng nhãn với danh sách di động");
  // Chữ kỳ vọng từ SRS §6.6, không lấy bảng nhãn từ mã đang kiểm.
  const examples = [
    ["create created", "Thêm"], ["update patch edit", "Sửa"], ["delete", "Xoá"],
    ["set put", "Đặt"], ["test", "Kiểm tra"], ["publish", "Công bố"], ["send", "Gửi"],
    ["confirm", "Xác nhận"], ["finalize", "Chốt"], ["unlock", "Mở khoá"],
    ["import", "Nhập"], ["export", "Xuất"], ["match", "Khớp bài"], ["dismiss", "Bỏ qua"], ["undismiss", "Đưa lại"],
    ["view view_detail", "Xem"], ["view_list", "Xem danh sách"], ["view_observations", "Xem ghi chú"],
    ["generate", "Tạo lịch"], ["clone", "Nhân bản"], ["items", "Đổi câu trong đề"], ["rubric", "Sửa tiêu chí"], ["set_tags", "Gắn thẻ"],
    ["schedule", "Lên lịch"], ["unschedule", "Huỷ lịch"], ["extend", "Gia hạn"], ["hold", "Giữ công bố"], ["regrade", "Chấm lại"],
    ["item_override", "Sửa điểm một câu"], ["score_adjust", "Điều chỉnh điểm"], ["answer answered", "Trả lời"],
    ["review approve", "Duyệt"], ["archive", "Lưu trữ"], ["reject", "Loại"], ["hide", "Ẩn"], ["unhide", "Hiện lại"],
    ["auto_hide", "Tự ẩn"], ["dismiss_reports", "Bỏ qua báo cáo"], ["open", "Mở"],
    ["headcount", "Nhập số đầu người"], ["clear_flags", "Bỏ cờ"], ["apply", "Áp dụng"],
    ["claimed", "Nhận xử lý"], ["released", "Trả lại"], ["dismissed", "Đóng"], ["autoclosed", "Tự đóng"],
  ].flatMap(([codes, label]) => codes.split(" ").map((code) => ({ code, label })));
  expect(examples).toHaveLength(53);
  await open(page, (r) => {
    const upper = new URL(r.request().url()).searchParams.has("cursor");
    const items = examples.map(({ code }, i) => row(i + (upper ? 100 : 0), { action: `unlisted.prefix.${upper ? code.toUpperCase() : code}` }));
    return r.fulfill(json(200, { items, next_cursor: upper ? null : "hoa" }));
  });
  const actions = page.getByRole("table", { name: /Nhật ký kiểm toán/ }).locator("tbody tr td:nth-child(4)");
  const labels = examples.map(({ label }) => label);
  await expect(actions).toHaveText(labels);
  await page.getByRole("button", { name: "Tải thêm", exact: true }).click();
  await expect(actions).toHaveText([...labels, ...labels]);
});

test("S08-3: Tab hoặc chạm 390 mở đủ giờ Việt Nam, không mở lọc hay GET", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "hai ngữ cảnh tự đặt viewport");
  for (const touch of [false, true]) {
    const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: touch ? 390 : 1440, height: 900 }, timezoneId: "America/Los_Angeles", hasTouch: touch });
    const page = await context.newPage();
    let calls = 0;
    await open(page, (r) => {
      calls++;
      return r.fulfill(json(200, { items: [row(1, { at: "2026-09-20T18:20:07Z" })], next_cursor: null }));
    });
    const exact = "21/09/2026 · 01:20:07";
    const button = page.getByRole("button", { name: exact });
    await expect(button.getByText(/01:20$/, { exact: false })).toBeVisible();
    await expect(button.getByText(exact)).toBeHidden();
    if (touch) await button.tap();
    else {
      await page.getByLabel("Đối tượng", { exact: true }).focus();
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused();
    }
    await expect(button.getByText(exact)).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Chỉ xem người này" })).toHaveCount(0);
    expect(calls).toBe(1);
    await context.close();
  }
});

test("Audit 390/1440: mép bộ lọc, cỡ giờ, vùng chạm và nhịp dòng", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "hai viewport đặt riêng");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, (r) => r.fulfill(json(200, { items: [row(1, { actor_name: "Nguyễn Thị Quản Trị", at: "2026-09-20T18:20:07Z" })], next_cursor: null })));
    const entity = page.getByLabel("Đối tượng", { exact: true });
    const desktop = width === 1440;
    const start = desktop
      ? page.getByRole("columnheader", { name: "Thời điểm" })
      : page.getByRole("list", { name: /Nhật ký kiểm toán/ }).getByRole("listitem");
    const filter = await entity.boundingBox();
    const edge = await start.boundingBox();
    expect(Math.abs((edge?.y ?? -100) - ((filter?.y ?? 0) + (filter?.height ?? 0)) - 12)).toBeLessThanOrEqual(1);

    const clock = page.getByRole("button", { name: "21/09/2026 · 01:20:07" });
    const time = clock.locator("time").filter({ visible: true });
    if (desktop) {
      const range = await page.getByRole("radiogroup", { name: "Khoảng thời gian" }).boundingBox();
      expect(Math.abs(((range?.y ?? -100) + (range?.height ?? 0)) - ((filter?.y ?? 0) + (filter?.height ?? 0)))).toBeLessThanOrEqual(1);
      await expect(time).toHaveCSS("font-size", await page.getByRole("cell", { name: "Nguyễn Thị Quản Trị · Quản trị", exact: true }).evaluate((cell) => getComputedStyle(cell).fontSize));
    } else {
      const person = start.getByText("Người: Nguyễn Thị Quản Trị · Quản trị", { exact: true });
      const fields = start.getByText("Mục đã đổi: lý do", { exact: true });
      const [personBox, timeBox, fieldsBox, touchBox] = await Promise.all([person.boundingBox(), time.boundingBox(), fields.boundingBox(), clock.boundingBox()]);
      const above = (timeBox?.y ?? -100) - (personBox?.y ?? 0);
      const below = (fieldsBox?.y ?? -100) - (timeBox?.y ?? 0);
      expect(above).toBeGreaterThan(0);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(5);
      expect(Math.min(touchBox?.width ?? 0, touchBox?.height ?? 0)).toBeGreaterThanOrEqual(44);
      await expect(time).toHaveCSS("font-size", await person.evaluate((p) => getComputedStyle(p).fontSize));
    }
  }
});

test("khoảng không có dòng → EmptyState một dòng", async ({ page }) => {
  await open(page, (r) => r.fulfill(json(200, { items: [], next_cursor: null })));
  await expect(page.getByText("Không có dòng nào trong khoảng này")).toBeVisible();
});

test("API lỗi → một thông báo + Thử lại", async ({ page }) => {
  await open(page, (r) => r.fulfill(json(500, { code: "INTERNAL", message: "Lỗi", trace_id: "t" })));
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
});

test("TEACHER mở thẳng URL → trang chặn chung, không gọi API (AC10)", async ({ page }) => {
  let asked = false;
  await asJwt(page, "TEACHER");
  await page.route("**/api/v1/admin/audit**", (r) => {
    asked = true;
    return r.fulfill(json(403, { code: "FORBIDDEN", message: "x", trace_id: "t" }));
  });
  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
  expect(asked).toBe(false);
});

test("375 px: không tràn ngang (AC10)", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "chỉ bề rộng di động");
  await open(page, (r) => r.fulfill(json(200, { items: [row(1), row(2)], next_cursor: null })));
  const list = page.getByRole("list", { name: /Nhật ký kiểm toán/ });
  await expect(list).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("table")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

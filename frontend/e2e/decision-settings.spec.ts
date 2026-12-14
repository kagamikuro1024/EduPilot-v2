import { expect, test, type Locator, type Page } from "@playwright/test";
import { acquireFakeApi, releaseFakeApi } from "./support/fake-api-lock";
import { DEC, decision, decisionCourse, decisionGate, decisionProvider, err, getLog, openLlm, provider } from "./support/llm-fixtures";

// US-DM-06: khối «Quyết định nhanh» ở /settings/llm — máy chủ giả theo hợp đồng thật (SRS FEAT-decision-model 6). Không gọi gateway thật.
const P = "/api/v1/admin/llm";
test.describe.configure({ mode: "serial" });
test.beforeAll(acquireFakeApi);
test.afterAll(releaseFakeApi);
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng; máy chủ giả dùng chung");
});

const open = (page: Page, over: Record<string, unknown[]> = {}) =>
  openLlm(page, "ADMIN", { [`GET ${P}/providers`]: [{ body: { items: [provider(), decisionProvider()], env_fallback: { active: false, providers: [] } } }], ...over } as never);
const rows = (page: Page) => page.locator("[data-part=decision-gate]");
const puts = (page: Page, path: string) => getLog(page, path).then((l) => l.filter((x) => x.method === "PUT"));
const THREADS = `${P}/decision/gates/THREADS_PRECHECK`;
const gateCommand = async (row: Locator, name: string) => {
  await row.getByRole("button", { name: /Thêm hành động cho/ }).click();
  await row.page().getByRole("menuitem", { name, exact: true }).click();
};

test("vị trí và hàng: một khối sau Chuỗi dự phòng; provider «Quyết định» · Giả; ba cổng theo thứ tự bảng; không câu mô tả", async ({ page }) => {
  await open(page);
  await expect(rows(page)).toHaveCount(3);
  const heads = await page.locator("[data-part=settings-section] h2:visible").allTextContents();
  expect(heads.slice(2, 5)).toEqual(["Chuỗi dự phòng", "Quyết định nhanh", "Mô hình tìm kiếm tài liệu"]);
  const block = page.locator("[data-part=decision-section]");
  await expect(block.locator("[data-part=decision-provider-status]")).toHaveText("Giả");
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).locator("label")).toHaveText(["Kiểm duyệt Hỏi đáp công khai", "Cờ chèn lệnh khi chấm", "Định tuyến câu hỏi chat"]);
  await expect(rows(page).locator("[data-part=decision-gate-state]")).toHaveText(["Tắt", "Tắt", "Tắt"]);
  // nhà «Quyết định» không lẫn vào danh sách nhà cung cấp
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(1);
  expect(await block.getByRole("button", { name: "Kiểm tra kết nối" }).count()).toBe(1);
  expect(await block.locator("p").evaluateAll((ps) => ps.filter((p) => /^(Cổng|Bật|Tắt)\b.{40,}/.test(p.textContent ?? "")).length)).toBe(0);
});

test("công tắc cổng: lạc quan + «Hoàn tác» ghi ngay; không toast «Thành công»", async ({ page }) => {
  await open(page, {
    [`PUT ${THREADS}`]: [
      { body: decisionGate("THREADS_PRECHECK", { enabled: true, version: 2 }) },
      { body: decisionGate("THREADS_PRECHECK", { enabled: false, version: 3 }) },
    ],
  });
  const row = rows(page).first();
  await row.getByRole("switch", { name: "Kiểm duyệt Hỏi đáp công khai" }).click();
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row.getByText("Đã bật Kiểm duyệt Hỏi đáp công khai")).toBeVisible();
  await expect(row.locator("[data-part=decision-gate-state]")).toContainText("Bật ở 0 lớp");
  await expect(page.locator('[role="status"]:has-text("Thành công")')).toHaveCount(0);
  expect(JSON.parse((await puts(page, THREADS))[0].body)).toEqual({ enabled: true, version: 1 });
  await row.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect.poll(async () => (await puts(page, THREADS)).length).toBe(2);
  expect(JSON.parse((await puts(page, THREADS))[1].body)).toEqual({ enabled: false, version: 2 });
});

test("409 VERSION_CONFLICT: tải lại hàng và báo tại chỗ, không đè im lặng", async ({ page }) => {
  await open(page, { [`PUT ${THREADS}`]: [err(409, "VERSION_CONFLICT", { details: { current_version: 5 } })] });
  const row = rows(page).first();
  await row.getByRole("switch", { name: "Kiểm duyệt Hỏi đáp công khai" }).click();
  await expect(row.getByText("Cài đặt vừa được người khác đổi. Đã tải lại.")).toBeVisible();
  await expect.poll(async () => (await getLog(page, `${P}/decision`)).filter((l) => l.method === "GET").length).toBeGreaterThanOrEqual(2);
});

test("tooltip hệ quả chỉ khi provider THẬT; bản giả không có", async ({ page }) => {
  await open(page);
  await expect(rows(page).locator("[role=tooltip]")).toHaveCount(0);
  await open(page, { [`GET ${P}/decision`]: [{ body: decision({ provider: { id: DEC.prov, model: "gemini-decision-1", status: "connected", fake: false }, real_allowed: true }) }] });
  await expect(rows(page).first().locator("[role=tooltip]")).toHaveText("Gửi nội dung đã che tới nhà cung cấp");
});

test("cài đặt nâng cao: ngưỡng / thời hạn có placeholder khoảng; 422 báo tại ô; dấu phẩy được nhận", async ({ page }) => {
  await open(page, {
    [`PUT ${THREADS}`]: [
      { status: 422, body: { code: "VALIDATION_FAILED", message: "m", trace_id: "c".repeat(32), details: [{ field: "threshold", code: "OUT_OF_RANGE", message: "Ngưỡng từ 0.01 đến 0.20." }] } },
      { body: decisionGate("THREADS_PRECHECK", { threshold: "0.100", version: 2 }) },
    ],
  });
  const row = rows(page).first();
  await gateCommand(row, "Cài đặt nâng cao");
  const th = row.getByLabel("Ngưỡng ε");
  await expect(th).toHaveAttribute("placeholder", "0,01–0,20");
  await expect(row.getByLabel("Thời hạn (ms)")).toHaveAttribute("placeholder", "200–5000");
  await th.fill("0,9");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(row.getByText("Ngưỡng từ 0.01 đến 0.20.")).toBeVisible();
  await th.fill("0,1");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(row.getByText("Đã lưu cài đặt nâng cao")).toBeVisible();
  const last = JSON.parse((await puts(page, THREADS)).at(-1)!.body);
  expect(last).toEqual({ threshold: "0.1", timeout_ms: 800, version: 1 });
});

test("theo lớp: công tắc khoá khi cổng tắt; bật cổng thì bật được từng lớp; tìm theo tên / mã", async ({ page }) => {
  const COURSES = `${P}/decision/courses`;
  await open(page, { [`GET ${COURSES}`]: [{ body: { items: [decisionCourse(1), decisionCourse(2, { enabled: true, version: 3 })], next_cursor: null } }] });
  const row = rows(page).first();
  await gateCommand(row, "Theo lớp");
  const table = row.locator("[data-part=decision-courses]");
  await expect(table.getByRole("switch")).toHaveCount(2);
  await expect(table.getByRole("switch").first()).toBeDisabled();
  await expect(table.locator("[role=tooltip]").first()).toHaveText("Đang tắt toàn hệ thống");
  // cổng bật toàn hệ thống: mở khoá
  await open(page, {
    [`GET ${P}/decision`]: [{ body: decision({ gates: [decisionGate("THREADS_PRECHECK", { enabled: true, courses_enabled: 1 })] }) }],
    [`GET ${COURSES}`]: [{ body: { items: [decisionCourse(1), decisionCourse(2, { enabled: true, version: 3 })], next_cursor: null } }],
    [`PUT /api/v1/courses/${decisionCourse(1).course_id}/decision-gates/THREADS_PRECHECK`]: [{ body: { gate: "THREADS_PRECHECK", enabled: true, effective: true, version: 1 } }],
  });
  const r2 = rows(page).first();
  await expect(r2.locator("[data-part=decision-gate-state]")).toContainText("Bật ở 1 lớp");
  await gateCommand(r2, "Theo lớp");
  const t2 = r2.locator("[data-part=decision-courses]");
  await expect(t2.getByRole("switch").first()).toBeEnabled();
  await t2.getByRole("switch").first().click();
  await expect.poll(async () => (await puts(page, `/api/v1/courses/${decisionCourse(1).course_id}/decision-gates/THREADS_PRECHECK`)).length).toBe(1);
  expect(JSON.parse((await puts(page, `/api/v1/courses/${decisionCourse(1).course_id}/decision-gates/THREADS_PRECHECK`))[0].body)).toEqual({ enabled: true, version: 0 });
  await t2.getByLabel("Tìm lớp").fill("IT200");
  await expect.poll(async () => (await getLog(page, COURSES)).some((l) => l.search.includes("q=IT200"))).toBe(true);
});

const JEV = "00000000-0000-4000-8000-0000000000a1";
const jev = (over: Record<string, unknown> = {}) =>
  decisionProvider({ id: JEV, name: "Jev", enabled: false, daily_call_limit: 3000, rpm_limit: 120, version: 4, models: [{ id: DEC.mReal, model: "jev-1.14.0", kind: "decision", dims: null, price_in: "1092.0000", price_out: "0.0000", enabled: true }], ...over });
const list = (items: unknown[]) => ({ [`GET ${P}/providers`]: [{ body: { items: [provider(), ...items], env_fallback: { active: false, providers: [] } } }] });
const block = (page: Page) => page.locator("[data-part=decision-section]");

test("thêm mô hình quyết định: gửi khoá, phiên bản, trần mỗi ngày; đang có bản khác bật thì lưu ở trạng thái tắt", async ({ page }) => {
  await open(page, { [`POST ${P}/providers`]: [{ status: 201, body: jev() }] });
  await block(page).getByRole("button", { name: "Thêm mô hình quyết định" }).click();
  const form = block(page).locator("[data-part=provider-form]");
  await form.getByLabel("Tên hiển thị").fill("Jev");
  await form.getByLabel("Phiên bản mô hình").fill("jev-1.14.0");
  await form.getByLabel("Lượt gọi tối đa mỗi ngày").fill("3000");
  await form.getByLabel("Khoá API").fill("khoa-thu-nghiem");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form).toHaveCount(0);
  const body = JSON.parse((await getLog(page, `${P}/providers`)).filter((l) => l.method === "POST")[0].body);
  expect(body).toMatchObject({ type: "decision", name: "Jev", api_key: "khoa-thu-nghiem", daily_call_limit: 3000, enabled: false });
  expect(body.models).toHaveLength(1);
  expect(body.models[0]).toMatchObject({ model: "jev-1.14.0", kind: "decision", enabled: true });
});

test("sửa phiên bản và trần; đổi khoá giữ nguyên các giới hạn đã đặt", async ({ page }) => {
  await open(page, { ...list([decisionProvider(), jev()]), [`PUT ${P}/providers/${JEV}`]: [{ body: jev({ version: 5 }) }, { body: jev({ version: 6 }) }] });
  const row = block(page).locator("[data-part=decision-provider]").filter({ hasText: "Jev" });
  await row.getByRole("button", { name: "Thêm hành động cho Jev" }).click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await row.getByLabel("Phiên bản mô hình").fill("jev-1.15.0");
  await row.getByLabel("Lượt gọi tối đa mỗi ngày").fill("500");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(row.locator("[data-part=provider-form]")).toHaveCount(0);
  const put = async (n: number) => JSON.parse((await puts(page, `${P}/providers/${JEV}`))[n].body);
  expect(await put(0)).toMatchObject({ daily_call_limit: 500, version: 4, enabled: false, models: [{ model: "jev-1.15.0" }] });
  expect(await put(0)).not.toHaveProperty("api_key");
  await row.getByRole("button", { name: "Thêm hành động cho Jev" }).click();
  await page.getByRole("menuitem", { name: "Đổi khoá" }).click();
  await row.getByLabel("Khoá API").fill("khoa-moi");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(row.locator("[data-part=provider-form]")).toHaveCount(0);
  expect(await put(1)).toMatchObject({ api_key: "khoa-moi", rpm_limit: 120, daily_call_limit: 3000, enabled: false });
});

test("đổi địa chỉ mà không nhập khoá: lỗi ngay ô khoá, giữ chữ đã gõ", async ({ page }) => {
  const message = "Đổi địa chỉ thì nhập lại khoá.";
  await open(page, { ...list([decisionProvider(), jev()]), [`PUT ${P}/providers/${JEV}`]: [{ status: 422, body: { code: "VALIDATION_FAILED", message: "m", trace_id: "c".repeat(32), details: [{ field: "api_key", code: "REQUIRED", message }] } }] });
  const row = block(page).locator("[data-part=decision-provider]").filter({ hasText: "Jev" });
  await row.getByRole("button", { name: "Thêm hành động cho Jev" }).click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await row.getByRole("button", { name: "Cài đặt nâng cao" }).click();
  await row.getByLabel("Địa chỉ máy chủ (tuỳ chọn)").fill("https://khac.example/v1");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(row.getByLabel("Khoá API")).toHaveAccessibleDescription(new RegExp(message));
  await expect(row.getByLabel("Địa chỉ máy chủ (tuỳ chọn)")).toHaveValue("https://khac.example/v1");
});

test("bật khi đang có bản khác bật: báo tại dòng", async ({ page }) => {
  const message = "Đang có mô hình quyết định khác được bật. Tắt nó trước.";
  await open(page, { ...list([decisionProvider(), jev()]), [`PUT ${P}/providers/${JEV}`]: [{ status: 422, body: { code: "VALIDATION_FAILED", message: "m", trace_id: "c".repeat(32), details: [{ field: "enabled", code: "DECISION_ALREADY_ENABLED", message }] } }] });
  const row = block(page).locator("[data-part=decision-provider]").filter({ hasText: "Jev" });
  await row.getByRole("switch").click();
  await expect(row.getByText(message)).toBeVisible();
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "false");
});

test("khoá lấy từ máy chủ được ghi rõ ở dòng và ở danh sách nhà cung cấp", async ({ page }) => {
  await open(page, { [`GET ${P}/providers`]: [{ body: { items: [provider(), decisionProvider({ key_source: "env", has_key: false })], env_fallback: { active: false, providers: ["openai", "fake"] } } }] });
  await expect(block(page).locator("[data-part=decision-provider]").getByText("Khoá trên máy chủ")).toBeVisible();
  await expect(page.getByText("Đang dùng khoá trên máy chủ: OpenAI")).toBeVisible();
});

test("bản thật khi chưa được phép: báo tại chỗ (DECISION_REAL_DISABLED)", async ({ page }) => {
  await open(page, { ...list([decisionProvider(), jev()]), [`PUT ${P}/providers/${JEV}`]: [err(409, "DECISION_REAL_DISABLED")] });
  const row = block(page).locator("[data-part=decision-provider]").filter({ hasText: "Jev" });
  await row.getByRole("switch").click();
  await expect(row.getByText("Chưa được phép dùng bản thật.")).toBeVisible();
});

test("chưa có mô hình quyết định: «Chưa cấu hình» + một nút Thêm mở form", async ({ page }) => {
  await open(page, { ...list([]), [`GET ${P}/decision`]: [{ body: decision({ provider: null }) }] });
  await expect(block(page).getByText("Chưa cấu hình")).toBeVisible();
  await block(page).getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(block(page).getByLabel("Phiên bản mô hình")).toBeVisible();
});

test("TEACHER không thấy khối và không gọi API decision (AC8)", async ({ page }) => {
  await openLlm(page, "TEACHER");
  await expect(page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quyết định nhanh" })).toHaveCount(0);
  expect((await getLog(page, `${P}/decision`)).length).toBe(0);
});

import AxeBuilder from "@axe-core/playwright";
import { acquireFakeApi, releaseFakeApi } from "./support/fake-api-lock";
import { BASE_URL } from "./support/env";
import { expect, test, type Page } from "@playwright/test";
import { loadAudit, runAudit } from "./support/audit";
import { CHAIN3, IDS, base, budget, decisionProvider, err, gemini, getLog, openLlm, provider, providers, reset, script, usage } from "./support/llm-fixtures";
import { asJwt } from "./support/session";

// US-P1-05: màn /settings/llm THẬT, thử với máy chủ giả theo hợp đồng thật (e2e/support/llm-fixtures.ts). Ca @real (gateway thật) không chạy ở CI.
const P = "/api/v1/admin/llm";
test.describe.configure({ mode: "serial" });
test.beforeAll(acquireFakeApi);
test.afterAll(releaseFakeApi);
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "tự đặt bề rộng; máy chủ giả dùng chung");
});
const putRoutes = (page: Page) => getLog(page, `${P}/routes`).then((l) => l.filter((x) => x.method === "PUT"));

test("sections: 5 phần đúng thứ tự (thêm «Quyết định nhanh», US-DM-06 AC1), không lồng, khoảng cách đều, 0 nút primary lúc đầu", async ({ page }) => {
  await openLlm(page, "ADMIN");
  await expect(page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 })).toBeVisible();
  const heads = await page.locator("[data-part=settings-section] h2:visible").allTextContents();
  expect(heads).toEqual(["Kết nối nhà cung cấp", "Mô hình theo tác vụ", "Chuỗi dự phòng", "Quyết định nhanh", "Mô hình tìm kiếm tài liệu"]);
  expect(await page.locator("[data-part=settings-section] [data-part=settings-section]").count()).toBe(0);
  const gaps = await page.locator("[data-part=settings-section]").evaluateAll((els) => els.slice(1).map((e, i) => Math.round(e.getBoundingClientRect().top - els[i].getBoundingClientRect().bottom)));
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
  expect(await page.locator('main [data-variant="primary"]:visible').count()).toBe(0);
  await expect(page.getByRole("heading", { name: "Mức dùng và ngân sách" })).toBeVisible();
});

test("đỏ chỉ là tín hiệu: lúc đầu tối đa 1 nút chữ đỏ (Thêm nhà cung cấp); Cài đặt nâng cao, Theo lớp, Đổi hạn mức không đỏ (DESIGN §22.10)", async ({ page }) => {
  await openLlm(page, "ADMIN");
  await expect(page.getByRole("heading", { name: "Mức dùng và ngân sách" })).toBeVisible();
  const red = await page.locator('main [data-variant="text"]:visible').allTextContents();
  expect(red.length).toBeLessThanOrEqual(1);
  for (const name of ["Cài đặt nâng cao", "Đổi hạn mức"]) {
    await expect(page.locator("main").getByRole("button", { name }).first()).toBeVisible();
    const vs = await page.locator("main").getByRole("button", { name }).evaluateAll((bs) => bs.map((b) => b.getAttribute("data-variant")));
    expect(vs.every((v) => v === "ghost")).toBe(true);
  }
  const gate = page.locator('[data-part="decision-gate"][data-gate="THREADS_PRECHECK"]');
  await expect(gate.getByRole("button", { name: "Theo lớp" })).toHaveCount(0);
  await expect(gate.getByRole("button", { name: "Cài đặt nâng cao" })).toHaveCount(0);
  await gate.getByRole("button", { name: "Thêm hành động cho Kiểm duyệt Hỏi đáp công khai" }).click();
  const ink = await gate.evaluate((e) => getComputedStyle(e).color);
  for (const name of ["Theo lớp", "Cài đặt nâng cao"]) {
    const item = page.getByRole("menuitem", { name });
    await expect(item).toBeVisible();
    await expect(item).toHaveCSS("color", ink);
  }
});

test("Test kết nối chậm 17 s (P-11-108: hạn 30 s): giữ «Đang kiểm tra…», không báo mất kết nối ở mốc 15 s của apiClient", async ({ page }) => {
  test.setTimeout(60_000);
  await openLlm(page, "ADMIN", { [`POST ${P}/providers/${IDS.openai}/test`]: [{ body: { ok: true, latency_ms: 17000 }, delay: 17_000 }] });
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
  const row = page.locator("[data-part=provider-row]").nth(0);
  await row.getByRole("button", { name: "Kiểm tra kết nối" }).click();
  await expect(row.getByRole("button", { name: /Đang kiểm tra/ })).toBeVisible();
  await page.waitForTimeout(16_000);
  await expect(row.getByRole("button", { name: /Đang kiểm tra/ })).toBeVisible();
  await expect(row.getByText("Kết nối tốt · 17000 ms")).toBeVisible({ timeout: 5000 });
});

test("provider row: Test kết nối ở mỗi hàng, lỗi ngay dưới hàng, thêm nhà bấm đúp Lưu chỉ 1 POST", async ({ page }) => {
  await openLlm(page, "ADMIN", {
    [`POST ${P}/providers/${IDS.gemini}/test`]: [{ body: { ok: false, error_kind: "AUTH", message: "Khoá API không được nhà cung cấp chấp nhận. Kiểm tra lại khoá.", latency_ms: 90 } }],
    [`POST ${P}/providers/${IDS.openai}/test`]: [{ body: { ok: true, latency_ms: 420 } }],
    [`POST ${P}/providers`]: [{ status: 201, body: provider({ id: "00000000-0000-7000-8000-000000000099", name: "Máy chủ trường", type: "fake" }), delay: 400 }],
  });
  const rows = page.locator("[data-part=provider-row]");
  await expect(rows).toHaveCount(2);
  await expect(rows.getByRole("button", { name: "Kiểm tra kết nối" })).toHaveCount(2); // khối «Quyết định nhanh» có nút Kiểm tra riêng (US-DM-06 AC2)
  expect(await rows.getByRole("button", { name: "Kiểm tra kết nối" }).evaluateAll((bs) => bs.every((b) => b.closest("[data-part=provider-row]") && b.getAttribute("data-variant") === "secondary"))).toBe(true);
  await expect(rows.nth(0).locator("[data-part=provider-status]")).toContainText("Đã kết nối");
  await expect(rows.nth(1).locator("[data-part=provider-status]")).toContainText("Lỗi xác thực");
  await rows.nth(1).getByRole("button", { name: "Kiểm tra kết nối" }).click();
  await expect(rows.nth(1).getByText("Khoá API không được nhà cung cấp chấp nhận. Kiểm tra lại khoá.")).toBeVisible();
  await rows.nth(0).getByRole("button", { name: "Kiểm tra kết nối" }).click();
  await expect(rows.nth(0).getByText("Kết nối tốt · 420 ms")).toBeVisible();
  await expect(page.locator('[role="status"]:has-text("Thành công")')).toHaveCount(0);

  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const form = page.locator("[data-part=provider-form]");
  await form.getByLabel("Loại nhà cung cấp").selectOption("fake");
  await form.getByLabel(/Tên hiển thị/).fill("Máy chủ trường");
  const save = form.getByRole("button", { name: "Lưu", exact: true });
  await save.dblclick();
  await expect.poll(async () => (await getLog(page, `${P}/providers`)).filter((l) => l.method === "POST").length).toBe(1);
  await page.waitForTimeout(700);
  expect((await getLog(page, `${P}/providers`)).filter((l) => l.method === "POST")).toHaveLength(1);
});

test("key write-only: khoá không bao giờ vào DOM / storage / console; ô khoá trống sau lưu", async ({ page }) => {
  const CANARY = "sk-CANARY-abcd1234wxyz";
  const logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  await openLlm(page, "ADMIN", { [`POST ${P}/providers`]: [{ status: 201, body: provider({ id: "00000000-0000-7000-8000-000000000098", name: "Mới" }) }] });
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const form = page.locator("[data-part=provider-form]");
  const key = form.getByLabel(/Khoá API/);
  await expect(key).toHaveAttribute("type", "password");
  await expect(key).toHaveAttribute("autocomplete", "new-password");
  await expect(key).toHaveAttribute("spellcheck", "false");
  await expect(key).toHaveValue("");
  await form.getByLabel(/Tên hiển thị/).fill("Mới");
  await key.fill(CANARY);
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form).toHaveCount(0);
  const body = (await getLog(page, `${P}/providers`)).find((l) => l.method === "POST")!.body;
  expect(JSON.parse(body).api_key).toBe(CANARY);
  const dump = await page.evaluate(() => document.body.innerHTML + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href + document.cookie);
  expect(dump).not.toContain(CANARY);
  expect(dump).not.toContain("wxyz");
  expect(logs.join("\n")).not.toContain("wxyz");
  for (const v of await page.locator("input[type=password]").evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value))) expect(v).toBe("");
  // Đổi khoá: ô trống khi mở
  await page.locator("[data-part=provider-row]").first().getByRole("button", { name: /Thêm hành động/ }).click();
  await page.getByRole("menuitem", { name: "Đổi khoá" }).click();
  await expect(page.locator("[data-part=provider-form]").getByLabel(/Khoá API/)).toHaveValue("");
  await expect(page.getByText("Để trống để giữ khoá hiện tại")).toBeVisible();
});

test("giá gợi ý: điền sẵn theo loại khi thêm, sửa được và gửi đúng giá đã sửa; sửa nhà cung cấp giữ giá đã lưu", async ({ page }) => {
  await openLlm(page, "ADMIN", { [`POST ${P}/providers`]: [{ status: 201, body: provider({ id: "00000000-0000-7000-8000-000000000097", name: "Nhà giá" }) }] });
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const form = page.locator("[data-part=provider-form]");
  await form.getByRole("button", { name: "Cài đặt nâng cao" }).click();
  const row = form.locator("[data-part=model-row]");
  const expectRow = async (model: string, vao: string, ra: string) => {
    await expect(row).toHaveCount(1);
    await expect(row.getByLabel("Tên mô hình")).toHaveValue(model);
    await expect(row.getByLabel(/Giá vào/)).toHaveValue(vao);
    await expect(row.getByLabel(/Giá ra/)).toHaveValue(ra);
  };
  await form.getByLabel("Loại nhà cung cấp").selectOption("gemini");
  await expectRow("gemini-3.6-flash", "19500", "97500");
  await form.getByLabel("Loại nhà cung cấp").selectOption("anthropic");
  await expectRow("claude-haiku-5-5", "2600", "13000");
  await row.getByLabel(/Giá vào/).fill("3000");
  await form.getByLabel(/Tên hiển thị/).fill("Nhà giá");
  await form.getByLabel(/Khoá API/).fill("k");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form).toHaveCount(0);
  const body = JSON.parse((await getLog(page, `${P}/providers`)).find((l) => l.method === "POST")!.body);
  expect(body.models).toMatchObject([{ model: "claude-haiku-5-5", price_in: "3000", price_out: "13000" }]);
  // Sửa: giá đã lưu không bị giá gợi ý ghi đè
  await page.locator("[data-part=provider-row]").first().getByRole("button", { name: /Thêm hành động/ }).click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  await form.getByRole("button", { name: "Cài đặt nâng cao" }).click();
  await expect(row.first().getByLabel("Tên mô hình")).toHaveValue("gpt-4o-mini");
  await expect(row.first().getByLabel(/Giá vào/)).toHaveValue("4000.0000");
});

test("wrong key: 422 PROVIDER_AUTH_FAILED ⇒ lỗi dưới ô khoá, không thêm hàng, giữ chữ đã gõ", async ({ page }) => {
  await openLlm(page, "ADMIN", {
    [`POST ${P}/providers`]: [{ status: 422, body: { code: "VALIDATION_FAILED", message: "m", trace_id: "c".repeat(32), details: [{ field: "api_key", code: "PROVIDER_AUTH_FAILED", message: "Khoá API không được nhà cung cấp chấp nhận. Kiểm tra lại khoá." }] } }],
  });
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const form = page.locator("[data-part=provider-form]");
  await form.getByLabel(/Tên hiển thị/).fill("Nhà thử");
  await form.getByLabel(/Khoá API/).fill("bad-key");
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  const key = form.getByLabel(/Khoá API/);
  await expect(key).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByText("Khoá API không được nhà cung cấp chấp nhận. Kiểm tra lại khoá.")).toBeVisible();
  await expect(form.getByText("Chưa lưu gì.")).toBeVisible();
  await expect(form.getByLabel(/Tên hiển thị/)).toHaveValue("Nhà thử");
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
});

test("routing: đổi mô hình lạc quan ≤ 100 ms, Hoàn tác ghi ngay, Lên bằng phím Enter", async ({ page }) => {
  const saved = { task: "CHAT", lane: "INTERACTIVE", chain: [CHAIN3[1], CHAIN3[0], CHAIN3[2]], params: { temperature: 0.2 }, version: 4, reindex_required: false };
  await openLlm(page, "ADMIN", { [`PUT ${P}/routes`]: [{ body: saved, delay: 500 }, { body: { ...saved, chain: CHAIN3, version: 5 } }, { body: { ...saved, version: 6 } }] });
  const row = page.locator('[data-part=route-row][data-task=CHAT]');
  const select = row.getByLabel("Mô hình cho Trả lời chat riêng");
  await expect(select).toHaveValue(IDS.m1);
  const t0 = Date.now();
  await select.selectOption(IDS.m2);
  await expect(select).toHaveValue(IDS.m2, { timeout: 100 });
  expect(Date.now() - t0).toBeLessThan(1500);
  await expect(row.locator("[data-part=undo-line], [role=status]").filter({ hasText: "Đã chuyển Trả lời chat riêng sang gpt-4o" })).toBeVisible();
  await expect.poll(async () => (await putRoutes(page)).length).toBe(1);
  const b1 = JSON.parse((await putRoutes(page))[0].body);
  expect(b1).toMatchObject({ task: "CHAT", chain: [IDS.m2, IDS.m1, IDS.m3], version: 3 });
  await page.waitForTimeout(600);
  await row.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(select).toHaveValue(IDS.m1);
  await expect.poll(async () => (await putRoutes(page)).length).toBe(2);
  expect(JSON.parse((await putRoutes(page))[1].body)).toMatchObject({ task: "CHAT", chain: [IDS.m1, IDS.m2, IDS.m3] });

  // thứ tự dự phòng bằng nút, chỉ bàn phím
  const fb = page.locator('[data-part=fallback-row][data-task=CHAT]');
  const down = fb.getByRole("button", { name: /Đưa gpt-4o xuống sau/ });
  await down.focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await putRoutes(page)).length).toBe(3);
  expect(JSON.parse((await putRoutes(page))[2].body).chain).toEqual([IDS.m1, IDS.m3, IDS.m2]);
  await expect(fb.locator("text=Chưa có dự phòng")).toHaveCount(0);
  // tác vụ chỉ có 1 mô hình ⇒ nhãn ngắn "Chưa có dự phòng" trên đúng dòng đó (không câu cảnh báo lặp mỗi dòng, #10)
  await expect(page.locator('[data-part=fallback-row][data-task=CLASSIFY]').getByText("Chưa có dự phòng", { exact: true })).toBeVisible();
  const oneModel = await page.locator("[data-part=fallback-row]").evaluateAll((rows) => rows.filter((r) => r.querySelectorAll("ol > li").length === 1).length);
  expect(oneModel).toBeGreaterThan(0);
  await expect(page.locator("[data-part=fallback-row]").getByText("Chưa có dự phòng", { exact: true })).toHaveCount(oneModel);
  await expect(page.locator("main").getByText(/nếu nhà cung cấp lỗi/)).toHaveCount(0);
  // nhãn làn
  await expect(row).toContainText("Trả lời ngay");
  await expect(page.locator('[data-part=route-row][data-task=GRADING]')).toContainText("Chạy nền");
});

test("embedding: chỉ mô hình 1536 chiều, đổi cần xác nhận, Để sau không gửi, xác nhận gửi 1 PUT, 422 báo đúng câu", async ({ page }) => {
  await openLlm(page, "ADMIN", {
    [`PUT ${P}/routes`]: [
      { ...err(422, "MODEL_DIMS_MISMATCH") },
      { body: { task: "EMBEDDING", lane: "BATCH", chain: [{ model_id: IDS.e2, provider_id: IDS.gemini, provider_name: "Gemini", model: "gemini-embedding" }], params: {}, version: 3, reindex_required: true } },
    ],
  });
  const sel = page.getByLabel("Đổi mô hình tìm kiếm tài liệu");
  await expect(sel).toBeVisible();
  await expect(page.getByText("1536 chiều").first()).toBeVisible();
  expect(await sel.locator("option").evaluateAll((os) => os.map((o) => o.getAttribute("data-dims")))).toEqual(["1536", "1536"]);
  await sel.selectOption(IDS.e2);
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("lập chỉ mục lại");
  await dlg.getByRole("button", { name: "Để sau" }).click();
  expect(await putRoutes(page)).toHaveLength(0);
  await sel.selectOption(IDS.e2);
  await page.getByRole("dialog").getByRole("button", { name: "Đổi mô hình" }).click();
  await expect(page.getByRole("dialog")).toContainText("Mô hình này không dùng được cho tìm kiếm tài liệu");
  await page.getByRole("dialog").getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await putRoutes(page)).toHaveLength(2);
  expect(JSON.parse((await putRoutes(page))[1].body)).toMatchObject({ task: "EMBEDDING", chain: [IDS.e2], version: 2 });
  await expect(page.getByText("Cần lập chỉ mục lại", { exact: true })).toBeVisible();
});

test("advanced: ẩn lúc đầu, mở có nhãn đơn vị, ngoài khoảng ⇒ lỗi và không PUT, giữ giá trị khi đóng / mở", async ({ page }) => {
  await openLlm(page, "ADMIN");
  await expect(page.getByLabel("Nhiệt độ")).toHaveCount(0);
  await expect(page.locator("[data-part=provider-row]").first()).not.toContainText("https://");
  const row = page.locator("[data-part=route-row][data-task=CHAT]");
  const toggle = row.getByRole("button", { name: "Cài đặt nâng cao" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const temp = row.getByLabel("Nhiệt độ");
  await expect(temp).toBeVisible();
  await expect(row.getByText(/Đơn vị: giây, 1–300/)).toBeVisible();
  await temp.fill("3");
  await row.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(temp).toHaveAttribute("aria-invalid", "true");
  expect(await putRoutes(page)).toHaveLength(0);
  await toggle.click();
  await toggle.click();
  await expect(row.getByLabel("Nhiệt độ")).toHaveValue("3");
});

test("usage|budget: 7 cột, số căn phải tabular-nums, cảnh báo 80 %, không vòng tiến độ, rỗng có câu", async ({ page }) => {
  await openLlm(page, "ADMIN", { [`GET ${P}/budget`]: [{ body: budget({ state: "warn", pct_today: 84 }) }] });
  const table = page.getByRole("table", { name: "Mức dùng theo tác vụ" });
  await expect(table).toBeVisible();
  expect(await table.locator("thead th").allTextContents()).toEqual(["Tác vụ", "Lượt gọi", "Token vào / ra", "Chi phí ước tính", "Phản hồi (95 %)", "Lỗi", "Chạy rút gọn"]);
  const cell = table.locator("tbody tr").first().locator("td").nth(3);
  await expect(cell).toHaveText("1.240.000 đ");
  expect(await cell.evaluate((e) => [getComputedStyle(e).textAlign, getComputedStyle(e).fontVariantNumeric])).toEqual(["right", expect.stringContaining("tabular-nums")]);
  const limits = page.locator('[data-part="budget"] dl');
  await expect(limits.locator("dt")).toHaveText(["Hôm nay", "Tháng này"]);
  await expect(limits.locator("dd")).toHaveText(["42.000 đ / 80.000 đ", "1.240.000 đ / 2.000.000 đ"]);
  await expect(page.getByText("Đã dùng 80 % ngân sách ngày.")).toBeVisible();
  expect(await page.locator("[data-part=budget] svg circle, [data-part=budget] [role=progressbar], [data-part=usage-section] [role=progressbar]").count()).toBe(0);
  // rỗng
  await reset(page);
  await script(page, base({ [`GET ${P}/usage`]: [{ body: usage([]) }] }));
  await page.getByRole("radio", { name: "30 ngày" }).click();
  await expect(page.getByText("Chưa có lượt gọi nào trong khoảng này")).toBeVisible();
});

// DEF-R3-01 (TC-P105-44): mọi tác vụ trong «Mức dùng theo tác vụ» có nhãn tiếng Việt; EMBEDDING không hiện chữ thô.
test("usage: tác vụ EMBEDDING / INSIGHT / QUESTION_GEN có nhãn tiếng Việt, không chữ kỹ thuật thô", async ({ page }) => {
  const row = (key: string) => ({ key, calls: 5, tokens_in: 10, tokens_out: 0, cost_est: "0.0000", latency_p50_ms: 10, latency_p95_ms: 20, errors: 0, degraded: 0 });
  await openLlm(page, "ADMIN", { [`GET ${P}/usage`]: [{ body: usage([row("EMBEDDING"), row("INSIGHT"), row("QUESTION_GEN")]) }] });
  const table = page.getByRole("table", { name: "Mức dùng theo tác vụ" });
  await expect(table).toBeVisible();
  const firstCol = await table.locator("tbody tr td:first-child").allTextContents();
  expect(firstCol).toEqual(["Đánh chỉ mục tài liệu", "Tóm tắt lớp học", "Sinh câu hỏi"]);
  expect(firstCol.join(" ")).not.toMatch(/\b(RAG|PII|trace|fallback|embedding|prompt)\b/i);
});

test("errors: tải lỗi 503 ⇒ thông báo chuẩn + Thử lại 1 request; LLM_NOT_CONFIGURED ⇒ mặc định + Thêm nhà cung cấp", async ({ page }) => {
  await openLlm(page, "ADMIN", { [`GET ${P}/providers`]: [err(503, "NOT_READY"), err(503, "NOT_READY"), err(503, "NOT_READY"), { body: providers() }] });
  const alert = page.getByRole("alert").filter({ hasText: "Chưa tải được cấu hình." });
  await expect(alert).toContainText("Chưa tải được cấu hình.", { timeout: 10_000 });
  await expect(alert).toContainText("Cấu hình hiện có không bị ảnh hưởng.");
  const before = (await getLog(page, `${P}/providers`)).length;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 })).toBeVisible();
  expect((await getLog(page, `${P}/providers`)).length).toBe(before + 1);

  await reset(page);
  await script(page, base({ [`GET ${P}/providers`]: [{ body: { items: [], env_fallback: { active: true, providers: ["fake"] } } }] }));
  await page.reload(); // token ở bộ nhớ mất khi tải lại; phiên khôi phục bằng refresh (cookie httpOnly)
  await expect(page.getByText("Chưa có nhà cung cấp", { exact: true })).toBeVisible();
  const add = page.getByRole("button", { name: "Thêm nhà cung cấp", exact: true });
  await expect(add).toHaveCount(1);
  await add.click();
  await expect(page.locator("[data-part=provider-form]")).toBeVisible();
});

test("errors: mất mạng khi Lưu ⇒ chữ giữ nguyên, Gửi lại cùng Idempotency-Key; 409 ⇒ hỏi giữ bản nào", async ({ page }) => {
  await openLlm(page, "ADMIN", { [`POST ${P}/providers`]: [{ status: 201, body: provider({ id: "00000000-0000-7000-8000-000000000097", name: "Nhà thử" }) }] });
  await expect(page.locator("[data-part=provider-row]")).toHaveCount(2);
  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const form = page.locator("[data-part=provider-form]");
  await form.getByLabel(/Tên hiển thị/).fill("Nhà thử");
  await form.getByLabel(/Khoá API/).fill("good-key");
  const keys: string[] = [];
  let fail = 3;
  await page.route("**/api/v1/admin/llm/providers", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    keys.push(route.request().headers()["idempotency-key"]);
    if (fail-- > 0) return route.abort("connectionfailed");
    return route.fallback();
  });
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form.getByRole("button", { name: "Gửi lại" })).toBeVisible();
  await expect(form.getByLabel(/Tên hiển thị/)).toHaveValue("Nhà thử");
  await form.getByRole("button", { name: "Gửi lại" }).click();
  await expect(form).toHaveCount(0);
  expect(new Set(keys).size).toBe(1);
  expect(keys.length).toBeGreaterThanOrEqual(4);

  // 409 trên tuyến
  await script(page, { [`PUT ${P}/routes`]: [err(409, "VERSION_CONFLICT", { details: { current_version: 9 } }), { body: { task: "CHAT", lane: "INTERACTIVE", chain: CHAIN3.slice().reverse(), params: {}, version: 10, reindex_required: false } }] });
  const row = page.locator("[data-part=route-row][data-task=CHAT]");
  await row.getByLabel("Mô hình cho Trả lời chat riêng").selectOption(IDS.m3);
  await expect(row.getByText("Cài đặt này vừa được người khác đổi. Giữ bản của bạn hay dùng bản mới?")).toBeVisible();
  await row.getByRole("button", { name: "Giữ bản của tôi" }).click();
  await expect.poll(async () => (await putRoutes(page)).length).toBe(2);
  expect(JSON.parse((await putRoutes(page))[1].body).version).toBe(9);
});

test("roles: SV / TA bị chặn và 0 request admin/llm; GV chỉ xem; Admin đủ", async ({ page }) => {
  const hits: string[] = [];
  page.on("request", (r) => /admin\/llm/.test(r.url()) && hits.push(r.url()));
  await reset(page);
  await script(page, base());
  for (const role of ["STUDENT", "TA"] as const) {
    await asJwt(page, role);
    await page.goto("/settings/llm");
    await expect(page.getByRole("heading", { name: "Bạn không có quyền xem màn này" })).toBeVisible();
    await expect(page.getByText("Trang này dành cho giảng viên và quản trị viên.")).toBeVisible();
  }
  expect(hits).toEqual([]);

  await openLlm(page, "TEACHER");
  await expect(page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 })).toBeVisible();
  await expect(page.getByText("Chỉ quản trị viên được thay đổi cấu hình.")).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: /Test kết nối|Kiểm tra kết nối|Xoá|Lưu|Thêm nhà cung cấp|Đổi hạn mức/ })).toHaveCount(0);
  await expect(page.locator("main [role=switch]")).toHaveCount(0);
  await expect(page.locator("main select")).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Mức dùng theo tác vụ" })).toBeVisible();

  await openLlm(page, "ADMIN", { [`GET ${P}/providers`]: [{ body: providers([provider(), gemini(), decisionProvider()]) }] }); // máy chủ trả cả nhà «Quyết định» cho ADMIN
  await expect(page.getByRole("button", { name: "Kiểm tra kết nối" })).toHaveCount(3); // 2 nhà cung cấp + hàng «Quyết định» (US-DM-06 AC2)
  await expect(page.locator("main [role=switch], main input[type=checkbox]").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Đổi hạn mức" })).toBeVisible();
});

test("S14-1: bốn tổ hợp nhà cung cấp còn đúng một lối thêm riêng mỗi loại", async ({ page }) => {
  for (const hasChat of [false, true]) {
    for (const hasDecision of [false, true]) {
      await openLlm(page, "ADMIN", {
        [`GET ${P}/providers`]: [{ body: providers([...(hasChat ? [provider()] : []), ...(hasDecision ? [decisionProvider()] : [])]) }],
      });
      const block = page.locator('[data-part="decision-section"]');
      await expect(page.getByText("Chưa có nhà cung cấp", { exact: true })).toHaveCount(hasChat ? 0 : 1);
      await expect(block.getByText("Chưa cấu hình", { exact: true })).toHaveCount(hasDecision ? 0 : 1);
      const chat = page.getByRole("button", { name: "Thêm nhà cung cấp", exact: true });
      const decision = block.getByRole("button", { name: hasDecision ? "Thêm mô hình quyết định" : "Thêm", exact: true });
      await expect(chat).toHaveCount(1);
      await expect(decision).toHaveCount(1);
      await chat.click();
      const form = page.getByRole("form", { name: "Thêm nhà cung cấp" });
      await expect(form.getByLabel("Loại nhà cung cấp").locator('option[value="decision"]')).toHaveCount(0);
      await form.getByRole("button", { name: "Hủy" }).click();
      await decision.click();
      await expect(block.getByLabel("Phiên bản mô hình")).toBeVisible();
      await expect(block.getByLabel("Khoá API")).toHaveValue("");
    }
  }
});

test("S14-2: gộp phần mặc định, giữ tất cả tác vụ chính và chọn được dự phòng đầu tiên; không có Jev", async ({ page }) => {
  await openLlm(page, "ADMIN", {
    [`GET ${P}/providers`]: [{ body: providers([provider(), gemini(), decisionProvider()]) }],
    [`PUT ${P}/routes`]: [{ body: { task: "CLASSIFY", lane: "NEAR_REALTIME", chain: CHAIN3.slice(0, 2), params: {}, version: 2, reindex_required: false } }],
  });
  await expect(page.locator("[data-part=route-row]")).toHaveCount(6);
  await expect(page.getByText("Các tác vụ khác dùng mặc định máy chủ", { exact: true })).toHaveCount(1);
  const row = page.locator('[data-part="fallback-row"][data-task="CLASSIFY"]');
  const select = row.getByLabel("Thêm dự phòng cho Phân loại câu hỏi");
  await expect(select.getByRole("option", { name: /Quyết định|decision-fake|Jev/i })).toHaveCount(0);
  await select.selectOption(IDS.m2);
  await row.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect.poll(async () => (await putRoutes(page)).length).toBe(1);
  expect(JSON.parse((await putRoutes(page))[0].body)).toMatchObject({ task: "CLASSIFY", chain: [IDS.m1, IDS.m2] });
  await expect(row.getByRole("button", { name: "Bỏ gpt-4o khỏi dự phòng, Phân loại câu hỏi" })).toBeVisible();

  await openLlm(page, "ADMIN", { [`GET ${P}/routes`]: [{ body: { items: [], embedding: null } }] });
  await expect(page.locator("[data-part=route-row]")).toHaveCount(6);
  await expect(page.getByText("Tất cả tác vụ dùng mặc định máy chủ", { exact: true })).toBeVisible();
  await expect(page.locator("[data-part=fallback-row]")).toHaveCount(0);
});

test("S14-6: tỷ lệ chưa làm tròn quyết màu và trần chiều dài, không giới hạn thì không vẽ", async ({ page }) => {
  const cases = [
    { daily_limit: "100", monthly_limit: "100", spent_today: "79.999", spent_month: "110", pct_today: 80, width: 79.999, tone: "ink" },
    { daily_limit: "100", monthly_limit: null, spent_today: "80", width: 80, tone: "amber" },
    { daily_limit: "0.00", monthly_limit: "100.00", spent_today: "0.0000", spent_month: "1.0000", width: 100, tone: "red" },
    { daily_limit: null, monthly_limit: "0.00", spent_month: "1.0000", width: 100, tone: "red" },
    { daily_limit: null, monthly_limit: "5.65", spent_month: "4.5200", width: 80, tone: "amber" },
    { daily_limit: null, monthly_limit: "5.65", spent_month: "4.5199", width: 4.5199 / 5.65 * 100, tone: "ink" },
    { daily_limit: null, monthly_limit: "100", spent_month: "99.999", pct_month: 100, width: 99.999, tone: "amber" },
    { daily_limit: null, monthly_limit: "100", spent_month: "100", width: 100, tone: "red" },
    { daily_limit: "100", monthly_limit: "100", spent_today: "110", spent_month: "2", width: 100, tone: "red" },
    { daily_limit: null, monthly_limit: null, width: 0, tone: null },
  ];
  for (const { width, tone, ...limits } of cases) {
    await openLlm(page, "ADMIN", { [`GET ${P}/budget`]: [{ body: budget(limits) }] });
    const box = page.locator('[data-part="budget"]');
    await expect(box.getByRole("button", { name: "Đổi hạn mức" })).toBeVisible();
    const meter = box.locator('[data-part="budget-meter"]');
    if (tone === null) {
      await expect(meter).toHaveCount(0);
    } else {
      await expect(meter).toHaveAttribute("data-tone", tone);
      const painted = await meter.locator("span").evaluate((el) => Number.parseFloat(el.style.width));
      expect(painted).toBeCloseTo(width, 4);
    }
  }
});

test("S14: ở 720 và 1440, công tắc, kiểm tra và menu cùng hàng cả lúc đang kiểm tra", async ({ page }) => {
  for (const width of [720, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const decision = decisionProvider();
    await openLlm(page, "ADMIN", {
      [`GET ${P}/providers`]: [{ body: providers([provider(), decision]) }],
      ...Object.fromEntries([IDS.openai, decision.id].map((id) => [
        `POST ${P}/providers/${id}/test`, [{ body: { ok: true, latency_ms: 420 }, delay: 1200 }],
      ])),
    });
    for (const part of ["provider-row", "decision-provider"]) {
      const row = page.locator(`[data-part="${part}"]`);
      const toggle = row.getByRole("switch");
      const menu = row.getByRole("button", { name: /^Thêm hành động cho / });
      const testButton = row.getByRole("button", { name: "Kiểm tra kết nối" });
      const sameLine = async (button: typeof testButton) => {
        const [a, b, c] = await Promise.all([toggle.boundingBox(), button.boundingBox(), menu.boundingBox()]);
        expect(a && b && c && a.y < b.y + b.height && a.y + a.height > b.y && c.y < b.y + b.height && c.y + c.height > b.y &&
          a.x + a.width <= b.x && b.x + b.width <= c.x, `${width} px, ${part}`).toBe(true);
      };
      await expect(testButton).toBeVisible();
      await sameLine(testButton);
      await testButton.click();
      const busy = row.getByRole("button", { name: "Đang kiểm tra…" });
      await expect(busy).toBeVisible();
      await sameLine(busy);
    }
  }
});

test("S14-4: ở 390 px, công tắc thẳng mép tên và giữ nhãn truy cập cho cả hai loại", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLlm(page, "ADMIN", {
    [`GET ${P}/providers`]: [{ body: providers([provider(), decisionProvider()]) }],
  });
  for (const [part, name] of [["provider-row", "OpenAI"], ["decision-provider", "Quyết định"]]) {
    const row = page.locator(`[data-part="${part}"]`);
    const toggle = row.getByRole("switch", { name: `Bật ${name}`, exact: true });
    await expect(toggle).toBeVisible();
    const [text, hit] = await Promise.all([row.getByText(name, { exact: true }).boundingBox(), toggle.boundingBox()]);
    expect(Math.abs((text?.x ?? -1) - (hit?.x ?? -100))).toBeLessThanOrEqual(1);
    expect(Math.min(hit?.width ?? 0, hit?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
});

test("copy: không có từ kỹ thuật, không toast Thành công (admin và giảng viên)", async ({ page }) => {
  for (const role of ["ADMIN", "TEACHER"] as const) {
      await openLlm(page, role);
    await expect(page.getByRole("heading", { name: "Mô hình tìm kiếm tài liệu", level: 2 })).toBeVisible();
    await page.waitForTimeout(300);
    // tên mô hình là DỮ LIỆU của nhà cung cấp (vd. text-embedding-3-small), không phải lời của màn
    const txt = (await page.locator("main").innerText()).replace(/text-embedding-3-small|gemini-embedding/g, "");
    expect(txt).not.toMatch(/\b(RAG|PII|trace|fallback|embedding|prompt)\b/i);
    await expect(page.locator('[role="status"]:has-text("Thành công")')).toHaveCount(0);
  }
});

test("mobile + keyboard + axe: 375/390 không tràn ngang, vùng chạm, thêm nhà chỉ bằng phím, axe 0 serious", async ({ browser }) => {
  test.setTimeout(120_000);
  const { AUDIT_SRC, TOUCH_SRC } = await loadAudit();
  for (const w of [375, 390]) {
    const context = await browser.newContext({ viewport: { width: w, height: 844 }, hasTouch: true, isMobile: true, locale: "vi-VN", baseURL: BASE_URL });
    const page = await context.newPage();
    // trên điện thoại chỉ Admin có "Thêm" ở thanh dưới: vào thẳng URL
    await openLlm(page, "ADMIN");
    await expect(page.getByRole("heading", { name: "Kết nối nhà cung cấp", level: 2 })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(TOUCH_SRC), `TOUCH @${w}`).toEqual([]);
    expect(await runAudit(page, AUDIT_SRC), `AUDIT @${w}`).toMatchObject({ ox: 0, cut: [], ell: [] });
    await context.close();
  }
  // bàn phím: mở form thêm, gõ, đi tới Lưu
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "vi-VN", baseURL: BASE_URL });
  const page = await ctx.newPage();
  await openLlm(page, "ADMIN", { [`POST ${P}/providers`]: [{ status: 201, body: provider({ id: "00000000-0000-7000-8000-000000000096", name: "Bàn phím" }) }] });
  const add = page.getByRole("button", { name: "Thêm nhà cung cấp" });
  await add.focus();
  await page.keyboard.press("Enter");
  const form = page.locator("[data-part=provider-form]");
  await form.getByLabel(/Loại nhà cung cấp/).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Bàn phím");
  await page.keyboard.press("Tab");
  await page.keyboard.type("good-key");
  await form.getByRole("button", { name: "Lưu", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(form).toHaveCount(0);
  expect((await getLog(page, `${P}/providers`)).filter((l) => l.method === "POST")).toHaveLength(1);
  await ctx.close();
});

test("axe: màn thật ở Admin và Giảng viên (1440 và 390) không có lỗi critical / serious", async ({ page }) => {
  test.setTimeout(120_000);
  const bad: string[] = [];
  for (const role of ["ADMIN", "TEACHER"] as const) {
    for (const w of [1440, 390]) {
          await page.setViewportSize({ width: w, height: w > 700 ? 900 : 844 });
      await openLlm(page, role);
      await expect(page.getByRole("heading", { name: "Mô hình tìm kiếm tài liệu", level: 2 })).toBeVisible();
      await page.waitForTimeout(300);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      for (const v of r.violations) if (v.impact === "critical" || v.impact === "serious") bad.push(`${role}@${w}: ${v.id} ×${v.nodes.length} ${v.nodes[0]?.target.join(" ")}`);
    }
  }
  expect(bad).toEqual([]);
});

// Ca cần gateway thật (không chạy ở CI): hai tab, khoá sai với fake FAKE_LLM_VALID_KEY, 403 khi ép bằng curl.
test("@real two tabs / wrong key / 403", async () => {
  test.skip(true, "@real: cần stack Go (docker-compose.test.yml) — QC chạy tay");
});


// DEF-R10.7-04: nhiều nhà cung cấp «Máy chủ riêng» không lặp chuỗi loại ở từng hàng — địa chỉ máy chủ đã phân biệt chúng.
test("nhiều nhà cung cấp máy chủ riêng: «Máy chủ riêng» không lặp ở từng hàng, mỗi hàng có địa chỉ riêng (DEF-R10.7-04)", async ({ page }) => {
  const items = Array.from({ length: 7 }, (_, i) =>
    provider({ id: `00000000-0000-7000-8000-0000000001${i}0`, type: "openai_compatible", name: `Trường ${i + 1}`, base_url: `https://llm${i + 1}.example.test/v1` }));
  await openLlm(page, "ADMIN", { [`GET ${P}/providers`]: [{ body: providers(items) }] });
  const rows = page.locator("[data-part=provider-row]");
  await expect(rows).toHaveCount(7);
  const repeats = await rows.evaluateAll((els) => els.filter((e) => (e.textContent ?? "").includes("Máy chủ riêng")).length);
  expect(repeats).toBeLessThan(3);
  await expect(rows.nth(6)).toContainText("https://llm7.example.test/v1");
});

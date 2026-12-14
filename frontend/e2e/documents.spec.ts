import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { asDemo } from "./support/session";
import { COURSE, DID, chunk, doc, docApi, err, json, noContent, stats } from "./support/doc-fixtures";

// US-P8-02: /documents THẬT (gateway giả theo hợp đồng thật, support/doc-fixtures.ts).
const D = `/courses/${COURSE}/documents`;
const list = (items: unknown[] = [doc()]) => json({ items, next_cursor: null });
const pdf = (name = "bai-giang.pdf") => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 x") });
const docRow = (page: Page, id: string) => page.locator(`[data-doc-id="${id}"]:visible, [aria-label="Tài liệu của lớp"] [data-row-key="${id}"]:visible`);
const docMenu = (page: Page, id: string) => docRow(page, id).getByRole("button", { name: /^Thao tác với / });
const menuItem = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });

async function open(page: Page, context: BrowserContext, h: Parameters<typeof docApi>[1] = {}, role: "teacher" | "ta" = "teacher") {
  await asDemo(context, role);
  const calls = await docApi(page, { [`GET ${D}`]: list(), [`GET ${D}/stats`]: json(stats()), ...h });
  await page.goto("/documents");
  await page.locator("[data-part=dropzone]").waitFor();
  return calls;
}

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "ca 375 không thuộc story này (≥ 720 px)");
});

test("tự cập nhật (DEF-R6-U11, TC-P8-01-17): hàng đang xử lý → Sẵn sàng sau ≤ 5 s; mọi hàng đã xong mà nơi khác tải lên → hàng mới hiện sau ≤ 35 s", async ({ page, context }) => {
  await page.clock.install();
  let phase = 0;
  const rows = () => (phase === 0 ? [doc({ id: "n1", title: "bai-giang-moi", status: "PROCESSING" })] : phase === 1 ? [doc({ id: "n1", title: "bai-giang-moi" })] : [doc({ id: "n1", title: "bai-giang-moi" }), doc({ id: "n2", title: "tu-curl-ben-ngoai", status: "QUEUED" })]);
  await open(page, context, { [`GET ${D}`]: (r) => r.fulfill(list(rows())) });
  const row = (n: string) => page.getByRole("row", { name: new RegExp(n) });
  await expect(row("bai-giang-moi")).toContainText("Đang xử lý");
  phase = 1;
  const received = page.waitForResponse(r => r.url().includes(`${D}?`) && r.ok());
  await page.clock.runFor(6000);
  const { items } = await (await received).json() as { items: Array<{ id: string; status: string }> };
  expect(items).toContainEqual(expect.objectContaining({ id: "n1", status: "READY" }));
  await expect(docRow(page, "n1")).toBeVisible();
  await expect(page.getByRole("columnheader").nth(5)).toHaveText("Trạng thái");
  await expect(docRow(page, "n1").getByRole("cell").nth(5)).toHaveText("");
  await expect(docRow(page, "n1")).not.toContainText("Đang xử lý");
  phase = 2;
  await page.clock.runFor(35000);
  await expect(row("tu-curl-ben-ngoai")).toContainText("Đang xử lý");
});

test("table: tên, loại, tuần, hai cờ, trạng thái, cập nhật; dải thống kê một dòng", async ({ page, context }) => {
  await open(page, context, { [`GET ${D}`]: list([doc(), doc({ id: "d2", title: "Slide TLS", status: "FAILED", error: "Không đọc được", use_for_rag: false }), doc({ id: "d3", title: "Từ lớp khác", shared_from: "761988" })]), [`GET ${D}/stats`]: json(stats({ total: 3, by_status: { READY: 1, FAILED: 1, PROCESSING: 1 } })) });
  const rows = page.locator("[data-part=doc-row]");
  await expect(rows).toHaveCount(3);
  await expect(page.locator("[data-part=doc-stats]")).toHaveText("3 tài liệu · 1 đang xử lý · 1 lỗi");
  await expect(rows.getByText("Lỗi — Không đọc được")).toBeVisible();
  await expect(rows.getByText("Chia sẻ từ 761988")).toBeVisible();
  await expect(docRow(page, DID).getByRole("cell").nth(3)).toHaveText("Dùng");
  await expect(docRow(page, "d2").getByRole("cell").nth(3)).toHaveText("Không");
  await docMenu(page, "d3").click();
  await expect(menuItem(page, "Ngừng dùng cho Trợ lý AI")).toBeDisabled();
  await expect(menuItem(page, "Ngừng dùng cho Trợ lý AI")).toHaveAccessibleDescription("Chỉ đổi được ở lớp gốc");
  await expect(page.locator('main [data-variant="primary"]:visible')).toHaveCount(1);
});

test("table 1440: lý do lỗi rất dài không ép cột Tên còn một ký tự mỗi dòng (D-R-05)", async ({ page, context }) => {
  const error = "Không trích được văn bản: docling-serve trả 500 — " + "x".repeat(300);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, context, { [`GET ${D}`]: list([doc({ id: "d2", title: "Slide TLS", status: "FAILED", error }), doc()]) });
  const rows = page.locator("[data-part=doc-row]");
  await expect(rows).toHaveCount(2);
  const name = await rows.first().locator("td").first().boundingBox();
  expect(name!.width).toBeGreaterThanOrEqual(160);
  for (const h of await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeLessThanOrEqual(56);
  await expect(rows.first().getByText(/^Lỗi — Không trích được/)).toHaveAttribute("title", error);
});

test("states: rỗng có Tải tài liệu lên; lỗi có Thử lại", async ({ page, context }) => {
  await open(page, context, { [`GET ${D}`]: list([]), [`GET ${D}/stats`]: json(stats({ total: 0, has_course_policy: false })) });
  await expect(page.getByText("Lớp chưa có tài liệu")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải tài liệu lên" })).toHaveCount(1); // chỉ nút ở đầu trang: rỗng không lặp nút (DESIGN §23.4)
  await page.unroute(`**/api/v1/courses/${COURSE}/documents**`);
  let n = 0;
  await docApi(page, { [`GET ${D}`]: (r) => (++n === 1 ? r.fulfill(err(500, "INTERNAL")) : r.fulfill(list())), [`GET ${D}/stats`]: json(stats()) });
  await page.reload();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator("[data-part=doc-row]")).toHaveCount(1);
});

test("answer key: chỉ khoá Hiện cho sinh viên, Đổi loại và cờ AI ở lớp gốc vẫn dùng được", async ({ page, context }) => {
  const key = doc({ id: "k1", title: "Đáp án tuần 1", type: "ANSWER_KEY", visible_to_students: false });
  const calls = await open(page, context, { [`GET ${D}`]: list([key]), [`PATCH ${D}/k1`]: json({ ...key, type: "LECTURE", version: 2 }) });
  const trigger = docMenu(page, "k1");
  await trigger.press("Enter");
  const type = menuItem(page, "Đổi loại");
  await expect(type).toBeFocused();
  await expect(type).toBeEnabled();
  await expect(menuItem(page, "Ngừng dùng cho Trợ lý AI")).toBeEnabled();
  await expect(menuItem(page, "Hiện cho sinh viên")).toBeDisabled();
  await expect(menuItem(page, "Hiện cho sinh viên")).toHaveAccessibleDescription("Đáp án không hiển thị cho sinh viên");
  await type.press("ArrowRight");
  const lecture = page.getByRole("menuitemradio", { name: "Bài giảng" });
  await expect(lecture).toBeFocused();
  await lecture.press("Escape");
  await expect(type).toBeFocused();
  await type.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Đáp án" })).toHaveAttribute("aria-checked", "true");
  await lecture.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(docRow(page, "k1").getByRole("cell").nth(1)).toHaveText("Bài giảng");
  expect(calls.filter(c => c.method === "PATCH").map(c => [c.path, JSON.parse(c.body)])).toEqual([[`${D}/k1`, { type: "LECTURE", version: 1 }]]);
});

test("lệnh khoá có lý do đọc bằng phím, không ghi khi Enter hay chuột (hàng chia sẻ và đáp án)", async ({ page, context }) => {
  const calls = await open(page, context, { [`GET ${D}`]: list([doc({ id: "s1", title: "Slide chia sẻ", shared_from: "761988" }), doc({ id: "k1", title: "Đáp án", type: "ANSWER_KEY", visible_to_students: false })]) });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 844 });
    const trigger = docMenu(page, "s1");
    await trigger.press("Enter");
    const type = menuItem(page, "Đổi loại");
    await expect(type).toBeFocused();
    await type.press("ArrowRight");
    await expect(type).toBeFocused();
    const commands = ["Đổi loại", "Ngừng dùng cho Trợ lý AI", "Ẩn với sinh viên", "Lập chỉ mục lại", "Xoá"];
    for (const command of commands) {
      const item = menuItem(page, command);
      await expect(item).toBeFocused();
      await expect(item).toBeDisabled();
      await expect(item).toHaveAccessibleDescription("Chỉ đổi được ở lớp gốc");
      await item.press("Enter");
      await item.click({ force: true });
      await item.press("ArrowDown");
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await docMenu(page, "k1").press("Enter");
    const show = menuItem(page, "Hiện cho sinh viên");
    await expect(show).toHaveAccessibleDescription("Đáp án không hiển thị cho sinh viên");
    await show.press("Enter");
    await show.click({ force: true });
    await page.keyboard.press("Escape");
  }
  expect(calls.filter(c => c.method === "PATCH" || c.method === "POST" || c.method === "DELETE")).toHaveLength(0);
});

test("course policy reminder: một dòng khi thiếu quy chế, nút mở chọn tệp; có rồi thì biến mất", async ({ page, context }) => {
  await open(page, context, { [`GET ${D}/stats`]: json(stats({ has_course_policy: false })) });
  await expect(page.getByText("Lớp chưa có quy chế môn học.")).toHaveCount(1);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Tải quy chế môn học" }).click();
  await chooser;
  await page.unroute(`**/api/v1/courses/${COURSE}/documents**`);
  await docApi(page, { [`GET ${D}`]: list(), [`GET ${D}/stats`]: json(stats()) });
  await page.reload();
  await page.locator("[data-part=dropzone]").waitFor();
  await expect(page.getByText("Lớp chưa có quy chế môn học.")).toHaveCount(0);
});

test("answer key row (DEF-R6-U7, US-P8-02 AC3): hàng ANSWER_KEY giữ cả hai lưu ý trên một dòng", async ({ page, context }) => {
  await open(page, context, { [`GET ${D}`]: list([doc({ id: "k1", title: "Đáp án tuần 1", type: "ANSWER_KEY", visible_to_students: false, use_for_rag: false }), doc()]) });
  const key = page.locator("[data-part=doc-row]", { hasText: "Đáp án tuần 1" });
  await expect(key.getByText("Không hiển thị cho sinh viên · Không dùng cho AI của sinh viên", { exact: true })).toBeVisible();
  await expect(page.locator("[data-part=doc-row]", { hasText: "Quy chế học vụ" }).getByText("Không hiển thị cho sinh viên")).toHaveCount(0);
});

test("reject before upload: sai loại / quá 50 MB báo ngay, không gọi presign", async ({ page, context }) => {
  const calls = await open(page, context);
  const big = join(tmpdir(), "lon.pdf");
  writeFileSync(big, Buffer.alloc(50 * 1024 * 1024 + 1));
  const txt = join(tmpdir(), "ghi-chu.txt");
  writeFileSync(txt, "x");
  await page.locator("[data-part=file-input]").setInputFiles([txt, big]);
  await expect(page.getByText("ghi-chu.txt: Dùng PDF, DOCX hoặc PPTX, tối đa 50 MB.")).toBeVisible(); // P-11-87: chữ theo SRS FEAT-docs-calendar 94
  await expect(page.getByText("lon.pdf: Dùng PDF, DOCX hoặc PPTX, tối đa 50 MB.")).toBeVisible();
  expect(calls.some((c) => c.path.includes("/uploads/"))).toBe(false);
});

const UP = `/courses/${COURSE}/uploads`;
const presignOk = (c: { put: string }) => json({ upload_id: "00000000-0000-7000-8000-0000000000u1", method: "PUT", url: c.put, headers: { "Content-Type": "application/pdf" }, blob_key: "k", expires_in: 600 });

test("dropzone + progress: hàng Đang tải → Đang xử lý (job) → biến khi xong (job đã xong ngay ở lần đọc đầu: không phụ thuộc SSE / thăm dò 2 s); hàng mới ở bảng", async ({ page, context }) => {
  await page.route("http://blob.test/put", (r) => r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  let job = 0;
  let uploaded = false;
  const calls = await open(page, context, {
    [`GET ${D}`]: (r) => r.fulfill(list(uploaded ? [doc(), doc({ id: "n1", title: "bai-giang", status: "PROCESSING" })] : [doc()])),
    [`POST ${UP}/presign`]: presignOk({ put: "http://blob.test/put" }),
    [`POST ${UP}/complete`]: (r) => { uploaded = true; return r.fulfill(json({ job_id: "00000000-0000-7000-8000-0000000000j1", document: doc({ id: "n1", title: "bai-giang", status: "QUEUED" }) }, 202)); },
    "GET /jobs/00000000-0000-7000-8000-0000000000j1": (r) => r.fulfill(json({ id: "00000000-0000-7000-8000-0000000000j1", status: ++job < 1 ? "RUNNING" : "SUCCEEDED", progress: 100 })),
  });
  await page.route("**/api/v1/jobs/**", (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204 }) : r.fallback()));
  await page.locator("[data-part=file-input]").setInputFiles(pdf());
  const row = page.locator("[data-part=upload-row]");
  await expect(row).toContainText("bai-giang.pdf");
  await expect(row).toContainText(/Đang tải|Đang xử lý/);
  await expect(row).toHaveCount(0, { timeout: 15_000 });
  const complete = calls.find((c) => c.path === `${UP}/complete`)!;
  expect(JSON.parse(complete.body)).toMatchObject({ title: "bai-giang", type: "LECTURE" });
  expect(complete.headers["idempotency-key"]).toBeTruthy();
});

test("S10-15: một Panel; thả đúng vùng dùng Bài giảng, quy chế chỉ áp cho chooser riêng", async ({ page, context }) => {
  await page.route("http://blob.test/put", (r) => r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
  const calls = await open(page, context, {
    [`GET ${D}/stats`]: json(stats({ has_course_policy: false })),
    [`POST ${UP}/presign`]: presignOk({ put: "http://blob.test/put" }),
    [`POST ${UP}/complete`]: json({ job_id: "job", document: doc() }, 202),
    "GET /jobs/job": json({ id: "job", status: "SUCCEEDED", progress: 100 }),
  });
  const payloads = () => calls.filter(c => c.method === "POST" && c.path === `${UP}/complete`).map(c => JSON.parse(c.body) as { type: string; title: string });
  const choose = async (button: string) => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: button, exact: true }).press("Enter");
    return chooser;
  };
  const zone = page.locator("[data-part=dropzone]");
  const overlay = page.getByText("Thả tệp để tải lên", { exact: true });
  const file = (name: string, type: string) => page.evaluateHandle(({ name, type }) => {
    const data = new DataTransfer();
    data.items.add(new File(["%PDF-1.4 x"], name, { type }));
    return data;
  }, { name, type });
  const text = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "chữ được chọn");
    data.setData("text/uri-list", "https://example.test");
    return data;
  });
  await expect(page.locator("main [data-ep-panel]:visible")).toHaveCount(1);
  await zone.dispatchEvent("dragenter", { dataTransfer: text });
  await zone.dispatchEvent("drop", { dataTransfer: text });
  await expect(overlay).toHaveCount(0);
  const outside = await file("ngoai.pdf", "application/pdf");
  await page.getByRole("banner").dispatchEvent("dragenter", { dataTransfer: outside });
  await page.getByRole("banner").dispatchEvent("drop", { dataTransfer: outside });
  await expect(overlay).toHaveCount(0);
  const invalid = await file("sai.txt", "text/plain");
  await zone.dispatchEvent("dragenter", { dataTransfer: invalid });
  await zone.dispatchEvent("drop", { dataTransfer: invalid });
  await expect(page.getByText("sai.txt: Dùng PDF, DOCX hoặc PPTX, tối đa 50 MB.")).toBeVisible();
  expect(calls.some(c => c.path.startsWith(`${UP}/`))).toBe(false);
  await (await choose("Tải quy chế môn học")).setFiles(pdf("quy-che.pdf"));
  await expect.poll(() => payloads().length).toBe(1);
  await choose("Tải quy chế môn học"); // huỷ, không đặt tệp
  await page.locator("[data-part=file-input]").dispatchEvent("cancel");
  await (await choose("Tải tài liệu lên")).setFiles(pdf("tai-chung.pdf"));
  await expect.poll(() => payloads().length).toBe(2);
  const dropped = await file("keo-tha.pdf", "application/pdf");
  await zone.dispatchEvent("dragenter", { dataTransfer: dropped });
  await expect(overlay).toBeVisible();
  await zone.dispatchEvent("dragleave", { dataTransfer: dropped });
  await expect(overlay).toHaveCount(0);
  await zone.dispatchEvent("dragenter", { dataTransfer: dropped });
  await zone.dispatchEvent("drop", { dataTransfer: dropped });
  await expect(overlay).toHaveCount(0);
  await expect.poll(() => payloads().map(({ type, title }) => ({ type, title }))).toEqual([
    { type: "COURSE_POLICY", title: "quy-che" },
    { type: "LECTURE", title: "tai-chung" },
    { type: "LECTURE", title: "keo-tha" },
  ]);
  expect(calls.filter(c => c.method === "POST" && c.path === `${UP}/presign`)).toHaveLength(3);
});

test("offline upload retry: mất mạng giữa chừng → Lỗi — Tải lại giữ tên tệp, tải lại đúng tệp đó, một lần complete", async ({ page, context }) => {
  let offline = true;
  await page.route("http://blob.test/put", (r) => (offline ? r.abort("failed") : r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "" })));
  const calls = await open(page, context, {
    [`POST ${UP}/presign`]: presignOk({ put: "http://blob.test/put" }),
    [`POST ${UP}/complete`]: json({ job_id: "00000000-0000-7000-8000-0000000000j1", document: doc({ id: "n1", status: "QUEUED" }) }, 202),
    "GET /jobs/00000000-0000-7000-8000-0000000000j1": json({ id: "j", status: "SUCCEEDED", progress: 100 }),
  });
  await page.locator("[data-part=file-input]").setInputFiles(pdf("bai-2.pdf"));
  const row = page.locator("[data-part=upload-row]");
  await expect(row).toContainText("Lỗi");
  await expect(row).toContainText("bai-2.pdf");
  offline = false;
  await row.getByRole("button", { name: "Tải lại" }).click();
  await expect(row).toHaveCount(0, { timeout: 15_000 });
  expect(calls.filter((c) => c.path === `${UP}/complete`)).toHaveLength(1);
});

test("keyboard: Enter trên nút tải mở hộp chọn tệp; lệnh AI đổi bằng phím cách", async ({ page, context }) => {
  const calls = await open(page, context, { [`PATCH ${D}/${DID}`]: (r) => r.fulfill(json(doc({ version: 2, use_for_rag: false }))) });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Tải tài liệu lên" }).press("Enter");
  await chooser;
  await docMenu(page, DID).press("Enter");
  await page.keyboard.press("ArrowDown");
  const ai = menuItem(page, "Ngừng dùng cho Trợ lý AI");
  await expect(ai).toBeFocused();
  await ai.press("Space");
  await expect(docRow(page, DID).getByRole("cell").nth(3)).toHaveText("Không");
  expect(calls.filter(c => c.method === "PATCH").map(c => JSON.parse(c.body))).toEqual([{ use_for_rag: false, version: 1 }]);
});

test("patch: lạc quan trên đúng ID; Hoàn tác dùng version trong ACK kể cả mở tài liệu khác lúc chờ", async ({ page, context }) => {
  let release!: () => void;
  const hold = new Promise<void>((ok) => { release = ok; });
  const other = doc({ id: "d2", title: "Slide TLS" });
  const calls = await open(page, context, {
    [`GET ${D}`]: list([doc(), other]),
    [`GET ${D}/d2/chunks`]: json({ items: [chunk(0)], next_cursor: null }),
    [`PATCH ${D}/${DID}`]: async (r) => {
      const body = r.request().postDataJSON() as { version: number; visible_to_students: boolean };
      if (body.version === 1) await hold;
      return r.fulfill(json(doc({ version: body.version + 1, visible_to_students: body.visible_to_students })));
    },
  });
  await docMenu(page, DID).click();
  await menuItem(page, "Ẩn với sinh viên").click();
  const vis = (id: string) => docRow(page, id).getByRole("cell").nth(4);
  await expect(vis(DID)).toHaveText("Ẩn");
  await expect(vis("d2")).toHaveText("Hiện");
  await docRow(page, "d2").getByRole("button", { name: other.title, exact: true }).press("Enter");
  await expect(page.getByRole("dialog", { name: other.title })).toBeVisible();
  release();
  await expect(page.getByRole("dialog", { name: other.title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Đã đổi cờ Hiện cho sinh viên")).toBeVisible();
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await expect(vis(DID)).toHaveText("Hiện");
  await expect(vis("d2")).toHaveText("Hiện");
  expect(calls.filter(c => c.method === "PATCH").map(c => [c.path, JSON.parse(c.body)])).toEqual([
    [`${D}/${DID}`, { visible_to_students: false, version: 1 }],
    [`${D}/${DID}`, { visible_to_students: true, version: 2 }],
  ]);
});

for (const mode of ["visibility", "answer-key", "newer-get"] as const) {
  test(`Undo 500 ${mode}: giữ ACK chưa có trong GET; GET mới hơn không bị kéo lùi`, async ({ page, context }) => {
    const typeChange = mode === "answer-key";
    const newer = mode === "newer-get";
    const after = doc({ ...(typeChange ? { type: "ANSWER_KEY" as const } : {}), version: 2, visible_to_students: false });
    const v3 = doc({ type: "EXAM_PAPER", version: 3, visible_to_students: false });
    let forward = false;
    let undoAttempts = 0;
    let releaseRead!: () => void;
    const holdRead = new Promise<void>((ok) => { releaseRead = ok; });
    let finishUndo!: () => void;
    const holdUndo = new Promise<void>((ok) => { finishUndo = ok; });
    const calls = await open(page, context, {
      [`GET ${D}`]: async (r) => {
        if (forward) await holdRead;
        return r.fulfill(list([forward && newer ? v3 : doc()]));
      },
      [`PATCH ${D}/${DID}`]: async (r) => {
        const body = r.request().postDataJSON() as { version: number };
        if (body.version === 1) {
          forward = true;
          return r.fulfill(json(after));
        }
        if (++undoAttempts === 1) {
          if (newer) await holdUndo;
          return r.fulfill(err(500, "INTERNAL"));
        }
        return r.fulfill(json(doc({ version: 3 })));
      },
    });
    const cells = docRow(page, DID).getByRole("cell");
    await docMenu(page, DID).click();
    if (typeChange) {
      await menuItem(page, "Đổi loại").press("ArrowRight");
      await page.getByRole("menuitemradio", { name: "Đáp án", exact: true }).press("Enter");
      await expect(cells.nth(1)).toHaveText("Đáp án");
    } else {
      await menuItem(page, "Ẩn với sinh viên").click();
    }
    await expect(cells.nth(4)).toHaveText("Ẩn");
    await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
    if (newer) {
      await expect(cells.nth(4)).toHaveText("Hiện");
      releaseRead();
      await expect(cells.nth(1)).toHaveText("Đề tham khảo");
      await expect(cells.nth(4)).toHaveText("Ẩn");
      finishUndo();
    }
    await expect(page.getByText("Chưa lưu được.", { exact: true })).toBeVisible();
    await expect(cells.nth(4)).toHaveText("Ẩn");
    if (typeChange) await expect(cells.nth(1)).toHaveText("Đáp án");
    if (newer) await expect(cells.nth(1)).toHaveText("Đề tham khảo");

    const reverse = { ...(typeChange ? { type: "LECTURE" } : {}), visible_to_students: true, version: 2 };
    const sent = () => calls.filter(c => c.method === "PATCH").map(c => [c.path, JSON.parse(c.body)]);
    expect(sent()).toEqual([
      [`${D}/${DID}`, typeChange ? { type: "ANSWER_KEY", version: 1 } : { visible_to_students: false, version: 1 }],
      [`${D}/${DID}`, reverse],
    ]);
    if (!newer) {
      await page.getByRole("button", { name: "Thử lại", exact: true }).click();
      await expect(cells.nth(4)).toHaveText("Hiện");
      await expect(cells.nth(1)).toHaveText("Bài giảng");
      await expect(page.getByText("Chưa lưu được.", { exact: true })).toHaveCount(0);
      expect(sent().slice(1)).toEqual([[`${D}/${DID}`, reverse], [`${D}/${DID}`, reverse]]);
      releaseRead();
    }
  });
}

test("patch 500: hoàn nguyên đúng hàng; Thử lại gửi đúng thay đổi/version", async ({ page, context }) => {
  let attempts = 0;
  const calls = await open(page, context, {
    [`PATCH ${D}/${DID}`]: (r) => r.fulfill(++attempts === 1 ? err(500, "INTERNAL") : json(doc({ version: 2, visible_to_students: false }))),
  });
  const vis = docRow(page, DID).getByRole("cell").nth(4);
  await docMenu(page, DID).click();
  await menuItem(page, "Ẩn với sinh viên").click();
  await expect(page.getByText("Chưa lưu được.", { exact: true })).toBeVisible();
  await expect(vis).toHaveText("Hiện");
  await expect(page.getByRole("button", { name: "Hoàn tác", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(vis).toHaveText("Ẩn");
  await expect(page.getByRole("button", { name: "Hoàn tác", exact: true })).toBeVisible();
  expect(calls.filter(c => c.method === "PATCH").map(c => [c.path, JSON.parse(c.body)])).toEqual([
    [`${D}/${DID}`, { visible_to_students: false, version: 1 }],
    [`${D}/${DID}`, { visible_to_students: false, version: 1 }],
  ]);
});

test("chunks: Drawer liệt kê đoạn, sửa đoạn và lưu; nhúng lỗi báo Chưa lưu được", async ({ page, context }) => {
  let fail = true;
  const calls = await open(page, context, {
    [`GET ${D}/${DID}/chunks`]: json({ items: [chunk(0), chunk(1)], next_cursor: null }),
    [`PATCH ${D}/${DID}/chunks/${chunk(0).id}`]: (r) => (fail ? r.fulfill(err(503, "CHAT_UNAVAILABLE")) : r.fulfill(json(chunk(0, { text: "Chữ mới" })))),
  });
  await page.locator("[data-part=doc-row]").getByRole("button", { name: "Quy chế học vụ" }).first().click();
  await expect(page.getByText("Nội dung đoạn 2")).toBeVisible();
  await page.getByRole("button", { name: "Sửa đoạn" }).first().click();
  await page.getByLabel("Nội dung đoạn").fill("Chữ mới");
  await page.getByRole("button", { name: "Lưu đoạn" }).click();
  await expect(page.getByText("Chưa lưu được. Thử lại.")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Lưu đoạn" }).click();
  await expect(page.getByLabel("Nội dung đoạn")).toHaveCount(0);
  expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(2);
});

test("delete: Giảng viên xoá có xác nhận nêu số cụ thể; TA không có mục Xoá", async ({ page, context }) => {
  const calls = await open(page, context, {
    [`GET ${D}/${DID}/impact`]: json({ chunks: 12, courses: 1 }),
    [`DELETE ${D}/${DID}`]: noContent,
  });
  await page.locator("[data-part=doc-row]").getByRole("button", { name: /Thao tác với Quy chế học vụ/ }).first().click();
  await page.getByRole("menuitem", { name: "Xoá" }).click();
  await expect(page.getByText("Xoá Quy chế học vụ?")).toBeVisible();
  await expect(page.getByText("12 đoạn và 1 lớp đang dùng tài liệu này sẽ mất nó.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Xoá" }).click();
  await expect.poll(() => calls.some((c) => c.method === "DELETE")).toBe(true);
});

test("TA: không có mục Xoá", async ({ page, context }) => {
  await open(page, context, {}, "ta");
  await page.locator("[data-part=doc-row]").getByRole("button", { name: /Thao tác với Quy chế học vụ/ }).first().click();
  await expect(page.getByRole("menuitem", { name: "Lập chỉ mục lại" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Xoá" })).toHaveCount(0);
});

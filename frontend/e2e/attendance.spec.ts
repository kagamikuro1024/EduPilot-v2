import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { NOW, attApi, conflict, err, gridBody, json, sessionRow, sid, student, students, COURSE } from "./support/att-fixtures";
import { asDemo } from "./support/session";

// US-P5-02: điểm danh THẬT. Gateway giả theo hợp đồng thật; `attApi` giữ trạng thái như máy chủ (đổi trạng thái → version + 1).
const SUB = "00000000-0000-7000-8000-0000000000a0"; // `sub` của JWT giả (support/session.ts)
const QKEY = (sessionNo = 2) => `ep:draft:${SUB}:attendance:v2:${COURSE}:${sessionRow(sessionNo).id}`;
const LEGACY_KEY = `ep:draft:${SUB}:attendance:${COURSE}:${sessionRow(2).id}`;

async function open(page: Page, context: BrowserContext, o: Parameters<typeof attApi>[1] = {}, url = "/attendance") {
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  const api = await attApi(page, o);
  await page.goto(url);
  await expect(page.locator("[data-part=student-row]")).not.toHaveCount(0);
  return api;
}
const row = (page: Page, i: number) => page.locator(`[data-part=student-row][data-student-id="${sid(i)}"]`);
const radio = (page: Page, i: number, label: string) => row(page, i).getByRole("radio", { name: `${label} — Sinh Viên ${String(i).padStart(2, "0")}`, exact: true });
const bodyOf = (c: { body: string }) => JSON.parse(c.body) as { records: Array<{ student_id: string; status: string; version?: number }>; complete: boolean };
const desktopOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "desktop", "đo một lần");

const dock = (page: Page) => page.locator("[data-part=att-save-bar]");
const savedButton = (page: Page) => dock(page).getByRole("button", { name: /^Đã lưu(?: ·|$)/ });
async function expectSaved(page: Page, timeout?: number) {
  await expect(dock(page).getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/, { timeout });
  await expect(savedButton(page)).toBeDisabled();
}

test("attendance session picker: mặc định buổi đang diễn ra, gần nhất trước, nhãn Đã điểm danh / Chưa điểm danh, ?session= chọn buổi", async ({ page, context }, info) => {
  desktopOnly(info);
  const list = [sessionRow(1, { attendance: { done_at: "2026-10-05T04:40:00Z", has_records: true } }), sessionRow(2), sessionRow(3)];
  await open(page, context, { sessions: list });
  const sel = page.locator("[data-part=att-session-select]");
  await expect(sel).toHaveValue(sessionRow(2).id);
  await expect(sel.locator("option")).toHaveText(["Buổi 3 · 09/10 · Chưa điểm danh", "Buổi 2 · 07/10 · Chưa điểm danh", "Buổi 1 · 05/10 · Đã điểm danh"]);
  await page.goto(`/attendance?session=${sessionRow(1).id}`);
  await expect(page.locator("[data-part=att-session-select]")).toHaveValue(sessionRow(1).id);
});

test("attendance empty no sessions: 'Lớp chưa có lịch buổi học' và nút về /calendar", async ({ page, context }, info) => {
  desktopOnly(info);
  await asDemo(context, "teacher");
  await attApi(page, { sessions: [] });
  await page.goto("/attendance");
  await expect(page.getByText("Lớp chưa có lịch buổi học")).toBeVisible();
  await expect(page.getByRole("link", { name: "Tạo lịch buổi học" })).toHaveAttribute("href", "/calendar");
});

test("attendance states: tải lưới lỗi nói chuyện gì xảy ra và có Thử lại", async ({ page, context }, info) => {
  desktopOnly(info);
  await asDemo(context, "teacher");
  let n = 0;
  await attApi(page, { h: { "GET attendance": (r) => (++n === 1 ? r.fulfill(err(500, "INTERNAL")) : r.fulfill(json(gridBody()))) } });
  await page.goto("/attendance");
  const retry = page.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator("[data-part=student-row]")).toHaveCount(30);
});

test("attendance grid keyboard: 1–4 đặt trạng thái rồi xuống hàng kế, ↑↓ đổi hàng, Shift+số giữ hàng, P ghi phát biểu; 30 hàng gửi MỘT lần", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await page.getByLabel(/Bảng điểm danh/).focus();
  await page.keyboard.press("4"); // hàng 1 vắng → xuống hàng 2
  await page.keyboard.press("2"); // hàng 2 muộn → xuống hàng 3
  await page.keyboard.press("ArrowUp"); // về hàng 2
  await page.keyboard.press("Shift+3"); // hàng 2 vắng phép, giữ hàng
  await page.keyboard.press("p"); // phát biểu hàng 2
  await expect(radio(page, 1, "Vắng")).toBeChecked();
  await expect(radio(page, 2, "Vắng phép")).toBeChecked();
  for (let i = 3; i <= 30; i++) await page.keyboard.press("ArrowDown").then(() => page.keyboard.press("1"));
  await expect.poll(() => api.puts().length, { timeout: 8000 }).toBe(1);
  const b = bodyOf(api.puts()[0]);
  expect(b.complete).toBe(false);
  expect(b.records.find((r) => r.student_id === sid(1))?.status).toBe("ABSENT");
  expect(b.records.find((r) => r.student_id === sid(2))?.status).toBe("EXCUSED");
  expect(api.calls.filter((c) => c.path.endsWith("/participation") && c.method === "POST")).toHaveLength(1);
});

test("attendance optimistic undo: đổi ngay, dòng 'Đã đánh Vắng · … Hoàn tác' tại chỗ, không toast, không hộp thoại; Hoàn tác trả trạng thái trước", async ({ page, context }, info) => {
  desktopOnly(info);
  await open(page, context);
  await radio(page, 3, "Vắng").check();
  await expect(radio(page, 3, "Vắng")).toBeChecked(); // ≤ 100 ms: không chờ mạng
  await expect(page.locator("[data-part=undo-line], main").getByText("Đã đánh Vắng · Sinh Viên 03")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(radio(page, 3, "Có mặt")).toBeChecked();
});

// DEF-R9.1-06 (TC-UX12-2): chấm đã chọn Muộn / Vắng phép / Vắng giữ đỏ khi chuột rê lên ô (luật rê chỉ cho ô chưa chọn).
test("attendance hover: chấm đã chọn giữ màu khi rê chuột, ô chưa chọn đổi sang mực", async ({ page, context }, info) => {
  desktopOnly(info);
  await open(page, context);
  const color = (loc: ReturnType<typeof radio>) => loc.evaluate((el) => getComputedStyle(el).borderTopColor);
  for (const label of ["Muộn", "Vắng phép", "Vắng"]) {
    await radio(page, 3, label).check();
    await page.mouse.move(0, 0);
    const away = await color(radio(page, 3, label));
    await radio(page, 3, label).hover();
    expect(await color(radio(page, 3, label)), label).toBe(away);
  }
  await page.mouse.move(0, 0);
  const idle = await color(radio(page, 3, "Có mặt"));
  await radio(page, 3, "Có mặt").hover({ force: true });
  expect(await color(radio(page, 3, "Có mặt"))).not.toBe(idle);
});

test("attendance save indicator: Đang lưu… rồi Đã lưu HH:MM sau 2 s yên lặng, một PUT complete:false với version đúng", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  const state = page.locator("[data-part=att-save-state]");
  await expect(state).toHaveText("Chưa có thay đổi");
  await radio(page, 4, "Vắng").check();
  await expect(state).toHaveText("Đang lưu…");
  await expect(state).toHaveText(/^Đã lưu \d{2}:\d{2}$/, { timeout: 8000 });
  expect(api.puts()).toHaveLength(1);
  const b = bodyOf(api.puts()[0]);
  expect(b.complete).toBe(false);
  expect(b.records).toEqual([{ student_id: sid(4), status: "ABSENT" }]); // hàng chưa có bản ghi: không gửi version
  await radio(page, 4, "Muộn").check(); // lần hai: version lấy từ phản hồi lần một
  await expect.poll(() => api.puts().length, { timeout: 8000 }).toBe(2);
  expect(bodyOf(api.puts()[1]).records).toEqual([{ student_id: sid(4), status: "LATE", version: 1 }]);
});

test("attendance 5xx keeps changes: PUT lỗi giữ lựa chọn, 'Chưa lưu được. Thử lại' rồi lưu thành công", async ({ page, context }, info) => {
  desktopOnly(info);
  let fail = true;
  const api = await open(page, context, { h: { "PUT attendance": (r, dflt) => (fail ? r.fulfill(err(503, "SERVICE_UNAVAILABLE")) : dflt(r)) } });
  await radio(page, 5, "Vắng").check();
  const notice = page.getByText("Chưa lưu được. Thử lại");
  await expect(notice).toBeVisible({ timeout: 8000 });
  await expect(radio(page, 5, "Vắng")).toBeChecked();
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator("[data-part=att-save-state]")).toHaveText(/^Đã lưu/, { timeout: 8000 });
  await expect(radio(page, 5, "Vắng")).toBeChecked();
  expect(api.puts().length).toBeGreaterThanOrEqual(2);
});

test("attendance complete inline confirm: Lưu điểm danh gửi complete:true một lần, thanh đáy báo giờ lưu, nút Đã lưu khoá, không hộp thoại", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  for (const i of [3, 7, 9]) await radio(page, i, "Vắng").check();
  await radio(page, 11, "Muộn").check();
  await page.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expectSaved(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(api.puts()).toHaveLength(1); // một lời gọi ghi cả lưới
  const b = bodyOf(api.puts()[0]);
  expect(b.complete).toBe(true);
  expect(b.records).toHaveLength(30);
  expect(b.records.filter((r) => r.status !== "PRESENT").map((r) => [r.student_id, r.status])).toEqual([[sid(3), "ABSENT"], [sid(7), "ABSENT"], [sid(9), "ABSENT"], [sid(11), "LATE"]]);
  await radio(page, 12, "Vắng").check(); // thay đổi mới mở lại nút
  await expect(page.getByRole("button", { name: "Lưu điểm danh" })).toBeEnabled();
});

test("attendance complete không có thay đổi vẫn gửi complete:true cho cả lưới (mặc định mọi người có mặt)", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await page.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expectSaved(page);
  expect(bodyOf(api.puts()[0]).records.every((r) => r.status === "PRESENT")).toBe(true);
  expect(bodyOf(api.puts()[0]).records).toHaveLength(30);
});

// techlead-ui 2026-11-25: nút «+ phát biểu» không được ẩn chờ rê chuột (cảm ứng không có hover; /attendance dùng ở 375 px): luôn hiện, không cần rê.
test("attendance speak visible without hover: nút ghi phát biểu hiện sẵn (opacity 1) mà chưa rê vào hàng", async ({ page, context }, info) => {
  await open(page, context);
  await page.mouse.move(0, 0);
  // ≥ 720 px: bảng (cột «Phát biểu»); < 720 px: hàng thu gọn có nút «+» riêng
  const speak = (info.project.name === "desktop" ? row(page, 6) : page.locator(`[data-part=att-row][data-student-id="${sid(6)}"]`)).getByRole("button", { name: /^Ghi phát biểu/ });
  await expect(speak).toBeVisible();
  expect(await speak.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect((await speak.boundingBox())!.width).toBeGreaterThanOrEqual(44);
});

test("attendance speak plus undo: + phát biểu · +0,25 tăng đếm ngay, POST có client_event_id, ba lần bấm = ba sự kiện, Hoàn tác = DELETE", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  const speak = row(page, 6).getByRole("button", { name: /^Ghi phát biểu/ });
  await speak.click();
  await expect(row(page, 6).locator("[data-part=speak-count]")).toHaveText(/^\+1\b/);
  await speak.click();
  await speak.click();
  await expect(row(page, 6).locator("[data-part=speak-count]")).toHaveText(/^\+3\b/);
  await expect.poll(() => api.calls.filter((c) => c.method === "POST").length).toBe(3);
  const ids = api.calls.filter((c) => c.method === "POST").map((c) => (JSON.parse(c.body) as { client_event_id: string; type: string }).client_event_id);
  expect(new Set(ids).size).toBe(3);
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(row(page, 6).locator("[data-part=speak-count]")).toHaveText(/^\+2\b/);
  await expect.poll(() => api.calls.filter((c) => c.method === "DELETE").length).toBe(1);
});

test("attendance two teachers conflict: 409 → 'Thầy Nam vừa đổi 1 dòng', chọn từng dòng, giữ phần còn lại; Lấy của Thầy Nam bỏ bản của mình, Giữ của tôi gửi lại với version mới", async ({ page, context }, info) => {
  desktopOnly(info);
  let calls = 0;
  const api = await open(page, context, {
    h: {
      "PUT attendance": (r) => {
        calls++;
        if (calls === 1) return r.fulfill(json({ code: "VERSION_CONFLICT", message: "m", trace_id: "b".repeat(32), details: { conflicts: [conflict(3, "ABSENT", "LATE"), conflict(8, "ABSENT", "EXCUSED")] } }, 409));
        const { records } = r.request().postDataJSON();
        return r.fulfill(json({ records: records.map((record: { version?: number }) => ({ ...record, version: (record.version ?? 0) + 1 })), done_at: null }));
      },
    },
  });
  for (const i of [3, 8, 9]) await radio(page, i, "Vắng").check();
  await expect(page.getByText("Thầy Nam vừa đổi 2 dòng")).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: "Lưu điểm danh" })).toBeDisabled();
  await row(page, 3).getByRole("button", { name: "Lấy của Thầy Nam" }).click();
  await expect(radio(page, 3, "Muộn")).toBeChecked();
  await row(page, 8).getByRole("button", { name: "Giữ của tôi" }).click();
  await expect(radio(page, 8, "Vắng")).toBeChecked();
  await expect(radio(page, 9, "Vắng")).toBeChecked(); // dòng không xung đột giữ nguyên
  await expect.poll(() => api.puts().length, { timeout: 8000 }).toBe(2);
  const second = bodyOf(api.puts()[1]);
  expect(second.records.map((r) => r.student_id).sort()).toEqual([sid(8), sid(9)].sort());
  expect(second.records.find((r) => r.student_id === sid(8))?.version).toBe(2);
});

test("attendance offline queue sync: mất mạng đánh vắng 3 người → banner 'Chưa có mạng · 3 thay đổi chờ lưu'; có mạng lại tự gửi đủ 3", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await context.setOffline(true);
  for (const i of [3, 4, 5]) await radio(page, i, "Vắng").check();
  await expect(page.locator("[data-part=offline-banner]")).toContainText("Chưa có mạng · 3 thay đổi chờ lưu");
  const stored = await page.evaluate((k) => localStorage.getItem(k), QKEY());
  expect(Object.keys(JSON.parse(stored ?? "{}").dirty ?? {})).toHaveLength(3);
  expect(api.puts()).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(() => api.puts().length, { timeout: 15000 }).toBe(1);
  expect(bodyOf(api.puts()[0]).records.map((r) => r.status)).toEqual(["ABSENT", "ABSENT", "ABSENT"]);
  await expect(page.locator("[data-part=offline-banner]")).not.toContainText("thay đổi chờ lưu");
});

test("attendance offline reload keeps queue: tải lại giữa chừng vẫn thấy lựa chọn và gửi tiếp", async ({ page, context }, info) => {
  desktopOnly(info);
  let down = true;
  const api = await open(page, context, { h: { "PUT attendance": (r, dflt) => (down ? r.abort("internetdisconnected") : dflt(r)) } });
  await radio(page, 6, "Vắng").check();
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k) != null, QKEY())).toBe(true);
  await page.reload();
  await expect(radio(page, 6, "Vắng")).toBeChecked();
  down = false;
  await expect.poll(() => api.puts().length, { timeout: 15000 }).toBeGreaterThanOrEqual(1);
  expect(bodyOf(api.puts().at(-1)!).records).toEqual([{ student_id: sid(6), status: "ABSENT" }]);
});

test("attendance offline complete (AC13, TC-P5-02-33): Lưu điểm danh lúc mất mạng xếp hàng cùng complete:true, có mạng thì gửi và đặt done_at — có hoặc không còn thay đổi chờ", async ({ page, context }, info) => {
  desktopOnly(info);
  let down = true; // gateway giả chạy trong route của Playwright nên vẫn trả lời khi context.setOffline: «mất mạng» phải ngắt cả lời gọi PUT (như ca «offline reload keeps queue»)
  const api = await open(page, context, { h: { "PUT attendance": (r, dflt) => (down ? r.abort("internetdisconnected") : dflt(r)) } });
  await context.setOffline(true);
  await radio(page, 3, "Vắng").check();
  await expect(page.locator("[data-part=att-save-state]")).toHaveText("Chờ mạng · 1 thay đổi");
  await expect(page.getByRole("button", { name: "Lưu điểm danh" }).first()).toBeEnabled({ timeout: 500 });
  await page.getByRole("button", { name: "Lưu điểm danh" }).first().click();
  await expect(savedButton(page)).toHaveCount(0); // chưa lên máy chủ thì không báo đã lưu
  down = false;
  await context.setOffline(false);
  await expectSaved(page, 15000);
  expect(api.puts().some((c) => bodyOf(c).complete)).toBe(true);
});

test("attendance offline complete không còn thay đổi chờ: bấm Lưu điểm danh khi offline vẫn gửi complete:true lúc có mạng", async ({ page, context }, info) => {
  desktopOnly(info);
  let down = true;
  await open(page, context, { h: { "PUT attendance": (r, dflt) => (down ? r.abort("internetdisconnected") : dflt(r)) } });
  await context.setOffline(true);
  await page.getByRole("button", { name: "Lưu điểm danh" }).first().click();
  await expect(savedButton(page)).toHaveCount(0);
  down = false;
  await context.setOffline(false);
  await expectSaved(page, 15000);
});

test("attendance logout asks first: còn thay đổi chưa lưu thì hỏi; Ở lại giữ nguyên, Đăng xuất xoá khoá attendance của người đó ở máy", async ({ page, context }, info) => {
  desktopOnly(info);
  await open(page, context, { h: { "PUT attendance": (r) => r.abort("internetdisconnected") } });
  await radio(page, 2, "Vắng").check();
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k) != null, QKEY())).toBe(true);
  const menu = async () => {
    await page.getByRole("button", { name: /Tài khoản|teacher|Người Thử/i }).first().click();
    await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  };
  await menu();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByText("Còn điểm danh chưa lưu")).toBeVisible();
  await dlg.getByRole("button", { name: "Ở lại" }).click();
  await expect(radio(page, 2, "Vắng")).toBeChecked();
  await menu();
  await page.getByRole("dialog").getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(":attendance:")));
  expect(left).toEqual([]);
});

test("attendance switch session keeps changes: đổi buổi khi còn thay đổi chưa lưu thì vẫn gửi phần của buổi cũ", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await radio(page, 3, "Vắng").check();
  await page.locator("[data-part=att-session-select]").selectOption(sessionRow(1).id);
  await expect.poll(() => api.puts().length, { timeout: 8000 }).toBe(1);
  expect(api.puts()[0].path).toContain(sessionRow(2).id);
  expect(bodyOf(api.puts()[0]).records).toEqual([{ student_id: sid(3), status: "ABSENT" }]);
});

test("attendance 375: hàng chỉ có chữ trạng thái, bấm hàng mở bốn lựa chọn ≥ 44 px, đổi một người ≤ 2 chạm, không tràn ngang", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 375, height: 812 });
  const api = await open(page, context, { grid: gridBody(2, [student(1), student(2, { record: { status: "ABSENT", note: null, version: 1, marked_by: { full_name: "Thầy Nam" }, marked_at: "2026-10-07T02:30:00Z" } }), student(3)]) }, "/attendance");
  await expect(page.locator("[data-part=att-row]").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator("[data-part=att-row][data-student-id]").nth(1).locator("[data-part=att-status]")).toHaveText("Vắng");
  let taps = 0;
  await page.locator("[data-part=att-row]").first().getByRole("button").first().click();
  taps++;
  const opts = page.getByRole("radiogroup").first().getByRole("radio");
  await expect(opts).toHaveCount(4);
  for (const o of await opts.all()) expect((await o.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await opts.nth(3).click();
  taps++;
  expect(taps).toBeLessThanOrEqual(2);
  await expect(page.locator("[data-part=att-row]").first().locator("[data-part=att-status]")).toHaveText("Vắng");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(api.puts()).toHaveLength(0); // chưa tới 2 s
});

// DEF-MOB-06 (qc TGT-02/ATT-02): hai vùng chạm trong một hàng điện thoại — nút mở hàng và nút «+ phát biểu» — cách nhau ≥ 8 px ở 360 và 375.
test("attendance 360/375: nút mở hàng và nút ghi phát biểu cách nhau ≥ 8 px, hàng không tràn", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context, { grid: gridBody(2, [student(1), student(2), student(3)]) }, "/attendance");
  for (const w of [360, 375]) {
    await page.setViewportSize({ width: w, height: 812 });
    await expect(page.locator("[data-part=att-row]").first()).toBeVisible();
    const gaps = await page.locator("[data-part=att-row]").evaluateAll((rows) =>
      rows.map((row) => {
        const [head, plus] = Array.from(row.querySelectorAll("button")).slice(0, 2).map((b) => b.getBoundingClientRect());
        return Math.round(plus.left - head.right);
      }),
    );
    expect(gaps.length, `${w}px`).toBeGreaterThan(0);
    expect(Math.min(...gaps), `${w}px`).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}px`).toBe(true);
  }
  expect(api.puts()).toHaveLength(0);
});

test("attendance 375 scripted under 15s: 3 vắng, 1 muộn, 1 phát biểu rồi Lưu điểm danh — đúng một PUT cho cả lưới, mỗi chạm phản hồi ≤ 100 ms", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 375, height: 812 });
  const api = await open(page, context, {}, "/attendance");
  await page.locator("[data-part=att-row]").first().waitFor();
  const t0 = Date.now();
  const rows = page.locator("[data-part=att-row]");
  async function mark(i: number, label: string) {
    await rows.nth(i).getByRole("button").first().click();
    const t = Date.now();
    await page.getByRole("radiogroup").getByRole("radio", { name: label, exact: true }).click();
    await expect(rows.nth(i).locator("[data-part=att-status]")).toHaveText(label);
    expect(Date.now() - t).toBeLessThan(1000); // trần rộng cho CI; mốc ≤ 100 ms đo ở TC tay
  }
  for (const i of [2, 5, 8]) await mark(i, "Vắng");
  await mark(10, "Muộn");
  await rows.nth(12).getByRole("button", { name: /^Ghi phát biểu/ }).click();
  await page.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expectSaved(page);
  expect(Date.now() - t0).toBeLessThan(15000);
  const last = bodyOf(api.puts().at(-1)!); // tự lưu giữa chừng (nếu có) không tính: lời gọi CUỐI ghi cả lưới
  expect(last.complete).toBe(true);
  expect(last.records).toHaveLength(30);
  expect(last.records.filter((r) => r.status === "ABSENT")).toHaveLength(3);
  expect(api.puts().filter((c) => bodyOf(c).complete)).toHaveLength(1);
  expect(students().length).toBe(30);
});

test("S05: lô tự lưu đang gửi, bấm Lưu hai lần vẫn hoàn tất một lần đủ 30 hàng, 2 vắng", async ({ page, context }, info) => {
  desktopOnly(info);
  const hold = Promise.withResolvers<void>();
  const api = await open(page, context, { h: { "PUT attendance": async (r, send) => {
    if (!JSON.parse(r.request().postData()!).complete) await hold.promise;
    await send(r);
  } } });
  const start = Date.now();
  try {
    await radio(page, 3, "Vắng").check();
    await radio(page, 7, "Vắng").check();
    await expect.poll(() => api.puts().length).toBe(1);
    expect(bodyOf(api.puts()[0]).complete).toBe(false);
    await dock(page).getByRole("button", { name: "Lưu điểm danh" }).dblclick();
  } finally {
    hold.resolve();
  }
  await expectSaved(page);
  const submissions = api.puts().map(bodyOf).filter((x) => x.complete);
  expect(submissions).toHaveLength(1);
  expect(submissions[0].records).toHaveLength(30);
  expect(submissions[0].records.filter((r) => r.status === "ABSENT").map((r) => r.student_id)).toEqual([sid(3), sid(7)]);
  expect(Date.now() - start).toBeLessThan(60_000);
});

test("S05: đổi buổi rồi quay lại A trước khi tự lưu xong vẫn chỉ chốt A một lần", async ({ page, context }, info) => {
  desktopOnly(info);
  const hold = Promise.withResolvers<void>();
  const api = await open(page, context, { h: { "PUT attendance": async (r, send) => {
    if (!JSON.parse(r.request().postData()!).complete) await hold.promise;
    await send(r);
  } } });
  const picker = page.locator("[data-part=att-session-select]");
  try {
    await radio(page, 3, "Vắng").check();
    await expect.poll(() => api.puts().length).toBe(1);
    await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
    await picker.selectOption(sessionRow(1).id);
    await expect(page.getByRole("table", { name: /^Điểm danh buổi 1/ })).toBeVisible();
    await picker.selectOption(sessionRow(2).id);
    await expect(radio(page, 3, "Vắng")).toBeChecked();
    expect(api.puts()).toHaveLength(1);
    await expect(dock(page).getByRole("button", { name: "Lưu điểm danh" })).toBeDisabled();
  } finally {
    hold.resolve();
  }
  await expectSaved(page);
  expect(api.puts()).toHaveLength(2);
  expect(api.puts().map((r) => r.path.split("/").at(-2))).toEqual([sessionRow(2).id, sessionRow(2).id]);
  const chot = bodyOf(api.puts()[1]);
  expect(chot.complete).toBe(true);
  expect(chot.records).toHaveLength(30);
  expect(chot.records.find((r) => r.student_id === sid(3))?.status).toBe("ABSENT");
});

test("S05: sửa thêm ô sau khi bấm Lưu, trước khi chốt bay, vẫn nằm trong lượt chốt", async ({ page, context }, info) => {
  desktopOnly(info);
  const hold = Promise.withResolvers<void>();
  const api = await open(page, context, { h: { "PUT attendance": async (r, send) => {
    if (r.request().postDataJSON().complete === false) await hold.promise;
    await send(r);
  } } });
  try {
    await radio(page, 3, "Vắng").check();
    await expect.poll(() => api.puts().length).toBe(1);
    await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
    await radio(page, 7, "Muộn").check();
  } finally {
    hold.resolve();
  }
  await expectSaved(page);
  const cms = api.puts().map(bodyOf).filter((b) => b.complete);
  expect(cms).toHaveLength(1);
  expect(cms[0].records.filter((r) => r.status !== "PRESENT").map(({ student_id, status }) => [student_id, status])).toEqual([[sid(3), "ABSENT"], [sid(7), "LATE"]]);
});

test("S05: offline rỗng vẫn giữ chốt khi sang buổi khác; có mạng chỉ chốt buổi A", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await context.setOffline(true);
  await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(dock(page).getByRole("status")).toHaveText("Chờ mạng · 1 thay đổi");
  await page.locator("[data-part=att-session-select]").selectOption(sessionRow(1).id);
  await expect(page).toHaveURL(new RegExp(sessionRow(1).id));
  await expect(page.getByText(/1 thay đổi chờ lưu/)).toBeVisible();
  expect(api.puts()).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.getByRole("table", { name: /^Điểm danh buổi 1/ })).toBeVisible();
  await expect.poll(() => api.puts().length).toBe(1);
  expect(api.puts()[0].path).toContain(sessionRow(2).id);
  expect(bodyOf(api.puts()[0])).toMatchObject({ complete: true });
  expect(bodyOf(api.puts()[0]).records).toHaveLength(30);
});

test("S05 review 1: offline chốt, sang Hôm nay rồi quay lại sửa ô — đúng một PUT", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("link", { name: "Điểm danh", exact: true }).click();
  await expect(radio(page, 7, "Muộn")).toBeVisible();
  const documentBornAt = await page.evaluate(() => performance.timeOrigin);
  await context.setOffline(true);
  await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
  // AppShell khoá link khi mất mạng; Back/Forward của trình duyệt vẫn đổi màn.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/1 thay đổi chờ lưu/)).toBeVisible();
  await page.goForward();
  await expect(radio(page, 7, "Muộn")).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentBornAt);
  await radio(page, 7, "Muộn").check();
  await expect(dock(page).getByRole("status")).toHaveText("Chờ mạng · 2 thay đổi");
  expect(api.puts()).toHaveLength(0);
  await context.setOffline(false);
  await expectSaved(page);
  expect(api.puts().map(bodyOf)).toEqual([{
    complete: true,
    records: students().map((s, i) => ({ student_id: s.id, status: i === 6 ? "LATE" : "PRESENT" })),
  }]);
});

test("S05 review 3: A → B → 409 → A giữ chặn, gửi sau khi chọn cho cả hai ô", async ({ page, context }, info) => {
  desktopOnly(info);
  const reply = Promise.withResolvers<void>();
  const submitted = Promise.withResolvers<void>();
  const theirs3 = conflict(3, "ABSENT", "LATE");
  const theirs8 = conflict(8, "ABSENT", "EXCUSED");
  let updated = false;
  const api = await open(page, context, { h: {
    "GET attendance": (r, send) => updated && r.request().url().includes(sessionRow(2).id) ? r.fulfill(json(gridBody(2,
      students().map((s, i) => i === 2 ? { ...s, record: theirs3.current } : i === 7 ? { ...s, record: theirs8.current } : s)))) : send(r),
    "PUT attendance": async (r, send) => {
      if (updated) return send(r);
      submitted.resolve();
      await reply.promise;
      updated = true;
      return r.fulfill(json({ code: "VERSION_CONFLICT", message: "m", details: { conflicts: [theirs3, theirs8] } }, 409));
    },
  } });
  const picker = page.getByRole("combobox", { name: "Buổi", exact: true });
  await radio(page, 3, "Vắng").check();
  await radio(page, 8, "Vắng").check();
  await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
  try {
    await submitted.promise;
    await picker.selectOption(sessionRow(1).id);
    await expect(page.getByRole("table", { name: /^Điểm danh buổi 1/ })).toBeVisible();
  } finally {
    reply.resolve();
  }
  await picker.selectOption(sessionRow(2).id);
  await expect(page.getByText("Thầy Nam vừa đổi 2 dòng")).toBeVisible();
  await expect(dock(page).getByRole("status")).toHaveText("Chưa lưu");
  await context.setOffline(true);
  await expect(page.getByText(/3 thay đổi chờ lưu/)).toBeVisible();
  await context.setOffline(false);
  await row(page, 3).getByRole("button", { name: "Lấy của Thầy Nam" }).click();
  await expect(dock(page).getByRole("button", { name: "Lưu điểm danh" })).toBeDisabled();
  expect(api.puts()).toHaveLength(1);
  await row(page, 8).getByRole("button", { name: "Giữ của tôi" }).click();
  await expectSaved(page);
  expect(api.puts()).toHaveLength(2);
  expect(bodyOf(api.puts()[1])).toMatchObject({ complete: true, records: expect.arrayContaining([
    { student_id: sid(3), status: "LATE", version: 2 },
    { student_id: sid(8), status: "ABSENT", version: 2 },
  ]) });
});

test("S05 review 3: kho cũ không version chỉ đối soát, không đổi lưới hay phát PUT", async ({ page, context }, info) => {
  desktopOnly(info);
  const theirs = conflict(3, "ABSENT", "LATE");
  const api = await open(page, context, { grid: gridBody(2, students().map((s, i) => i === 2 ? { ...s, record: theirs.current } : s)) });
  const legacy = await page.evaluate(({ key, studentId }) => {
    const raw = JSON.stringify({ savedAt: Date.now(), saved_at: null, rev_local: 1, dirty: { [studentId]: { kind: "mark", status: "ABSENT" } } });
    localStorage.setItem(key, raw);
    return raw;
  }, { key: LEGACY_KEY, studentId: sid(3) });
  await page.reload();
  await page.getByText("Nháp cũ cần đối soát", { exact: true }).click();
  await expect(page.getByText("Sinh Viên 03 · Vắng", { exact: true })).toBeVisible();
  await expect(radio(page, 3, "Muộn")).toBeChecked();
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.getByText("Nháp cũ cần đối soát", { exact: true })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), LEGACY_KEY)).toBe(legacy);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").dirty, QKEY())).toEqual({});
  expect(api.puts()).toHaveLength(0);
});

test("S05 review 3: nháp v2 giữ version 1 khi GET thấy version 2 cho tới khi chọn Giữ của tôi", async ({ page, context }, info) => {
  desktopOnly(info);
  const theirs = conflict(3, "ABSENT", "LATE");
  const api = await open(page, context, { grid: gridBody(2, students().map((s, i) => i === 2 ? { ...s, record: theirs.current } : s)) });
  await page.evaluate(({ key, studentId }) => {
    localStorage.setItem(key, JSON.stringify({
      savedAt: Date.now(), saved_at: null, rev_local: 1,
      dirty: { [studentId]: { kind: "mark", status: "ABSENT", version: 1 } },
    }));
  }, { key: QKEY(), studentId: sid(3) });
  await page.reload();
  await expect(page.getByText("Thầy Nam vừa đổi 1 dòng")).toBeVisible();
  await expect(dock(page).getByRole("status")).toHaveText("Chưa lưu");
  const raw = await page.evaluate((key) => localStorage.getItem(key), QKEY());
  expect(raw).not.toContain("Thầy Nam");
  expect(JSON.parse(raw ?? "{}").dirty[sid(3)].version).toBe(1);
  await context.setOffline(true);
  await context.setOffline(false);
  expect(api.puts()).toHaveLength(0);
  await row(page, 3).getByRole("button", { name: "Giữ của tôi" }).click();
  await expect.poll(() => api.puts().length).toBe(1);
  expect(bodyOf(api.puts()[0])).toEqual({ complete: false, records: [{ student_id: sid(3), status: "ABSENT", version: 2 }] });
});

test("S05 review 3: tự lưu v1 lên v2 khi sửa tiếp cùng ô, phiên bản sau reload là của mình", async ({ page, context }, info) => {
  desktopOnly(info);
  const hold = Promise.withResolvers<void>();
  const old = conflict(3, "ABSENT", "PRESENT").current;
  let record = { ...old, version: 1 };
  let sent = 0;
  const api = await open(page, context, { h: {
    "GET attendance": (r) => r.fulfill(json(gridBody(2, students().map((s, i) => i === 2 ? { ...s, record } : s)))),
    "PUT attendance": async (r) => {
      const body = r.request().postDataJSON();
      if (++sent === 1) await hold.promise;
      record = { ...record, version: record.version + 1, status: body.records[0].status };
      return r.fulfill(json({ records: [{ student_id: sid(3), status: record.status, version: record.version }], done_at: null }));
    },
  } });
  await radio(page, 3, "Vắng").check();
  await expect.poll(() => api.puts().length).toBe(1);
  await radio(page, 3, "Muộn").check();
  hold.resolve();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").dirty, QKEY())).toEqual({
    [sid(3)]: { kind: "mark", status: "LATE", version: 2 },
  });
  await page.reload();
  await expect.poll(() => api.puts().length).toBe(2);
  expect(api.puts().map(bodyOf)).toEqual([
    { complete: false, records: [{ student_id: sid(3), status: "ABSENT", version: 1 }] },
    { complete: false, records: [{ student_id: sid(3), status: "LATE", version: 2 }] },
  ]);
  await expect(radio(page, 3, "Muộn")).toBeChecked();
  await expect(page.getByText(/vừa đổi 1 dòng/)).toHaveCount(0);
});

test("S05 review: máy chủ đã ghi nhưng mất phản hồi → reload không hỏi xung đột với mình", async ({ page, context }, info) => {
  desktopOnly(info);
  const recorded = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const initial = { ...conflict(3, "ABSENT", "PRESENT").current, version: 1 };
  let current = initial;
  let done: string | null = null;
  let posted = 0;
  const api = await open(page, context, { h: {
    "GET attendance": (r) => r.fulfill(json(gridBody(2, students().map((s, i) => i === 2 ? { ...s, record: current } : s), done))),
    "PUT attendance": async (r) => {
      const { records, complete } = r.request().postDataJSON();
      if (++posted === 1) {
        current = { ...initial, status: "ABSENT", version: 2 };
        if (complete) done = new Date(NOW).toISOString();
        recorded.resolve();
        await release.promise;
      }
      return r.fulfill(json({ records: records.map((r: { student_id: string }) => ({ ...r, version: r.student_id === sid(3) ? 2 : 1 })), done_at: done }));
    },
  } });
  try {
    await radio(page, 3, "Vắng").check();
    await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
    await recorded.promise;
    await page.reload();
    await expectSaved(page);
    await expect(radio(page, 3, "Vắng")).toBeChecked();
    await expect(page.getByRole("button", { name: "Giữ của tôi", exact: true })).toHaveCount(0);
    expect(api.puts()).toHaveLength(2);
    expect(bodyOf(api.puts()[1])).toMatchObject({ complete: true, records: expect.arrayContaining([{ student_id: sid(3), status: "ABSENT", version: 1 }]) });
  } finally {
    release.resolve();
  }
});

test("S05 review: lỗi 4xx khác 409/422 rời sang Hôm nay rồi Back thì được lưu lại", async ({ page, context }, info) => {
  desktopOnly(info);
  let refused = true;
  const api = await open(page, context, { h: { "PUT attendance": (r, send) => refused ? r.fulfill(err(400, "BAD_REQUEST")) : send(r) } });
  await radio(page, 3, "Vắng").check();
  await expect(dock(page).getByRole("status")).toHaveText("Chưa lưu");
  expect(api.puts()).toHaveLength(1);
  refused = false;
  await page.getByRole("link", { name: "Hôm nay", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(dock(page).getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
  await expect(radio(page, 3, "Vắng")).toBeChecked();
  expect(api.puts().map(bodyOf)).toEqual(Array.from({ length: 2 }, () => ({ complete: false, records: [{ student_id: sid(3), status: "ABSENT" }] })));
});

test("S05 review: 409 đến sau khi sửa tiếp ô thì Giữ của tôi gửi Vắng phép mới nhất", async ({ page, context }, info) => {
  desktopOnly(info);
  const release = Promise.withResolvers<void>();
  let submitted = 0;
  const api = await open(page, context, { h: { "PUT attendance": async (r) => {
    if (++submitted > 1) return r.fulfill(json({ records: [{ student_id: sid(3), status: "EXCUSED", version: 3 }], done_at: null }));
    await release.promise;
    return r.fulfill(json({ code: "VERSION_CONFLICT", message: "m", details: { conflicts: [conflict(3, "ABSENT", "LATE")] } }, 409));
  } } });
  try {
    await radio(page, 3, "Vắng").check();
    await expect.poll(() => api.puts().length).toBe(1);
    await radio(page, 3, "Vắng phép").check();
  } finally {
    release.resolve();
  }
  const affected = row(page, 3);
  await expect(affected.getByText("· Vắng phép", { exact: true })).toBeVisible();
  await expect(radio(page, 3, "Vắng phép")).toBeChecked();
  await affected.getByRole("button", { name: "Giữ của tôi", exact: true }).click();
  await expect.poll(() => api.puts().length).toBe(2);
  expect(bodyOf(api.puts()[1])).toEqual({ complete: false, records: [{ student_id: sid(3), status: "EXCUSED", version: 2 }] });
  await expect(radio(page, 3, "Vắng phép")).toBeChecked();
});

test("S05: chốt offline đếm trong banner và hỏi khi đăng xuất, không gửi dưới tài khoản kế", async ({ page, context }, info) => {
  desktopOnly(info);
  const api = await open(page, context);
  await context.setOffline(true);
  await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(page.getByText(/1 thay đổi chờ lưu/)).toBeVisible();
  await page.getByRole("button", { name: /Tài khoản|teacher|Người Thử/i }).first().click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Còn điểm danh chưa lưu")).toBeVisible();
  // Cho tải shell đăng nhập trên localhost; trình duyệt và gateway điểm danh vẫn ở chế độ mất mạng.
  await page.route(/\/login(?:\?|$)/, async (r) => r.fulfill({ response: await r.fetch() }));
  await dialog.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate((k) => localStorage.getItem(k), QKEY())).toBeNull();
  const otherSub = "00000000-0000-7000-8000-0000000000a1";
  const otherSid = "00000000-0000-7000-8000-0000000000b1";
  await asDemo(context, "ta", { sub: otherSub, sid: otherSid });
  await context.setOffline(false);
  await page.goto("/attendance");
  await expect(page.getByRole("table", { name: /^Điểm danh buổi 2/ })).toBeVisible();
  const write = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/attendance"));
  await radio(page, 4, "Muộn").check();
  const auth = (await write).headers().authorization;
  expect(JSON.parse(Buffer.from(auth.split(".")[1], "base64url").toString())).toMatchObject({ sub: otherSub, sid: otherSid });
  await expect.poll(() => api.puts().length).toBe(1);
  expect(bodyOf(api.puts()[0])).toEqual({ complete: false, records: [{ student_id: sid(4), status: "LATE" }] });
});

test("S05-4: lỗi hoàn tất khi hàng đợi rỗng báo Chưa lưu, bấm lại vẫn gửi đủ hàng", async ({ page, context }, info) => {
  desktopOnly(info);
  let fail = true;
  const api = await open(page, context, { h: {
    "PUT attendance": (r, send) => fail ? r.fulfill(err(503, "SERVICE_UNAVAILABLE")) : send(r),
  } });
  const save = dock(page).getByRole("button", { name: "Lưu điểm danh" });
  await save.click();
  await expect(dock(page).getByRole("status")).toHaveText("Chưa lưu");
  fail = false;
  await save.click();
  await expectSaved(page);
  const requests = api.puts().map(bodyOf);
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(request.complete).toBe(true);
    expect(request.records).toHaveLength(30);
  }
});

test("S05-1 @1440: 60 sinh viên cuộn theo trang, đầu bảng vẫn dính khi hàng cuối vào màn", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, context, { grid: gridBody(2, students(60)) });
  await expect(page.locator("[data-part=student-row]")).toHaveCount(60);
  await expect(dock(page)).toHaveCount(1);
  await expect(dock(page)).toBeInViewport();
  const col = page.getByRole("columnheader", { name: "Sinh viên", exact: true });
  await expect(page.getByRole("columnheader", { name: "Có mặt 1", exact: true })).toBeVisible();
  const last = row(page, 60);
  await last.evaluate((el) => {
    const save = document.querySelector("[data-part=att-save-bar]")!.getBoundingClientRect();
    window.scrollBy({ top: el.getBoundingClientRect().bottom - save.top + 8, behavior: "instant" });
  });
  await expect(last).toBeInViewport();
  await expect.poll(() => col.evaluate((el) => {
    const top = document.querySelector("[data-part=topbar]")!.getBoundingClientRect().bottom;
    return Math.round(el.getBoundingClientRect().top - top);
  })).toBe(0);
  await expect.poll(() => last.evaluate((el) => {
    const save = document.querySelector("[data-part=att-save-bar]")!.getBoundingClientRect().top;
    return Math.round(el.getBoundingClientRect().bottom - save);
  })).toBeLessThanOrEqual(0);
  const innerScroll = await last.evaluate((el) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return true;
    }
    return false;
  });
  expect(innerScroll).toBe(false);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("S05-3 @375: Tab vào hàng, mũi tên tới SV cuối và lối ghi vẫn trên dock", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, context, { grid: gridBody(2, students(60)) });
  const grid = page.locator("[data-part=attendance-grid]");
  const head = (i: number) => grid.locator(`[data-part=att-row][data-student-id="${sid(i)}"] [data-att-focus]`);
  await page.getByRole("combobox", { name: "Buổi", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(grid).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(head(1)).toBeFocused();
  for (let i = 1; i < 60; i++) await page.keyboard.press("ArrowDown");
  await expect(head(60)).toBeFocused();
  const visibleAboveDock = (el: Element) => Math.round(el.getBoundingClientRect().bottom - document.querySelector("[data-part=att-save-bar]")!.getBoundingClientRect().top);
  await expect.poll(() => head(60).evaluate(visibleAboveDock)).toBeLessThanOrEqual(0);
  await page.keyboard.press("Tab");
  const speak = grid.getByRole("button", { name: "Ghi phát biểu · Sinh Viên 60" });
  await expect(speak).toBeFocused();
  await expect.poll(() => speak.evaluate(visibleAboveDock)).toBeLessThanOrEqual(0);
});

// US-P6-05 AC4: công thức chưa xác nhận → MỘT dòng mỏng trên bảng + `Xem công thức`; không chặn điểm danh; CONFIRMED không hiện.
for (const [state, shown] of [["NO_POLICY", true], ["DRAFT_READY", true], ["CONFIRMED", false]] as const) {
  test(`attendance notice: công thức ${state} ${shown ? "hiện dòng nhắc" : "không có dòng nhắc"}`, async ({ page, context }, info) => {
    desktopOnly(info);
    await asDemo(context, "teacher");
    await page.clock.setFixedTime(NOW);
    const api = await attApi(page);
    await page.route("**/api/v1/courses/*/grade-scheme/status", (r) =>
      r.fulfill(json({ state, unclear_count: 0, has_policy: state !== "NO_POLICY", pending_draft: false, gradebook: { status: "OPEN", snapshot_version: 0 } })));
    await page.goto("/attendance");
    await expect(page.locator("[data-part=student-row]")).toHaveCount(30);
    const notice = page.getByText("Công thức điểm chưa xác nhận", { exact: true });
    if (!shown) {
      await expect(notice).toHaveCount(0);
      return;
    }
    await expect(notice).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Xem công thức" })).toHaveAttribute("href", `/gradebook/scheme?course=${COURSE}`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByLabel(/Bảng điểm danh/).focus();
    await page.keyboard.press("4"); // vẫn điểm danh được
    await expect(radio(page, 1, "Vắng")).toBeChecked();
    expect(api).toBeTruthy();
  });
}

// US-UX91-12 AC7: ở di động khối cảnh báo công thức một dòng ≤ 56 px, nút vẫn ≥ 44 px
test("attendance notice mobile: khối cảnh báo công thức cao ≤ 56 px", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile", "đo ở di động");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  await attApi(page);
  await page.route("**/api/v1/courses/*/grade-scheme/status", (r) =>
    r.fulfill(json({ state: "NO_POLICY", unclear_count: 0, has_policy: false, pending_draft: false, gradebook: { status: "OPEN", snapshot_version: 0 } })));
  await page.goto("/attendance");
  await expect(page.getByRole("link", { name: "Xem công thức" })).toBeVisible();
  const box = await page.getByRole("status").filter({ hasText: "Công thức" }).boundingBox();
  expect(box!.height).toBeLessThanOrEqual(56);
  expect((await page.getByRole("link", { name: "Xem công thức" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

// QC L2.10: dòng cảnh báo công thức không dính ô chọn Buổi và đầu bảng (khoảng thở ≥ 8 px mỗi phía)
test("attendance notice: dòng cảnh báo công thức cách ô chọn Buổi và đầu bảng ≥ 8 px", async ({ page, context }) => {
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  await attApi(page);
  await page.route("**/api/v1/courses/*/grade-scheme/status", (r) =>
    r.fulfill(json({ state: "NO_POLICY", unclear_count: 0, has_policy: false, pending_draft: false, gradebook: { status: "OPEN", snapshot_version: 0 } })));
  await page.goto("/attendance");
  await expect(page.getByRole("link", { name: "Xem công thức" })).toBeVisible();
  const sel = (await page.locator("[data-part=att-session-select]").boundingBox())!;
  const note = (await page.getByRole("status").filter({ hasText: "Công thức" }).boundingBox())!;
  const table = (await page.getByLabel(/Bảng điểm danh/).boundingBox())!;
  expect(note.y - (sel.y + sel.height)).toBeGreaterThanOrEqual(8);
  expect(table.y - (note.y + note.height)).toBeGreaterThanOrEqual(8);
});

// QC VPS: 375 px nhãn ô chọn Buổi không bị cắt giữa từ («…Chưa điểm danl»)
test("attendance @375: ô chọn Buổi đủ rộng cho nhãn dài nhất, không cắt chữ", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile", "đo ở di động");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  await attApi(page, { sessions: [sessionRow(1), sessionRow(2), sessionRow(3)] });
  await page.goto("/attendance");
  const sel = page.locator("[data-part=att-session-select]");
  await expect(sel).toBeVisible();
  const m = await sel.evaluate((e: HTMLSelectElement) => {
    const cs = getComputedStyle(e);
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const text = Math.max(...[...e.options].map((o) => c.measureText(o.textContent ?? "").width));
    const room = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 28; // 28: mũi tên chọn
    return { text: Math.round(text), room: Math.round(room) };
  });
  expect(m.text).toBeLessThanOrEqual(m.room);
});

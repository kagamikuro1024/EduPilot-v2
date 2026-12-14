import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { NOW, attApi, conflict, err, gridBody, json, sessionRow, sid, student, students, COURSE } from "./support/att-fixtures";
import { asDemo } from "./support/session";
import { rgbOf } from "./support/colors";
import { measureFrame } from "./support/frame";

// US-AS-04…07, 11: điểm danh bằng mã trên /attendance (DESIGN §14.8 «Self check-in on this route»). Gateway giả theo hợp đồng thật.
const SESSION = sessionRow(2).id;
const WID = "00000000-0000-7000-8000-0000000007b1";
const BASE = `**/api/v1/courses/${COURSE}`;
const policy = { self_checkin: true, rotate_seconds: 10, late_after_min: 15, require: "WEB", geo_check: false };
const win = (over: Record<string, unknown> = {}) => ({ id: WID, round: 1, opened_at: new Date(NOW - 60_000).toISOString(), closes_at: new Date(NOW + 600_000).toISOString(), closed_at: null, headcount: null, checked_in: 2, over_headcount: false, ...over });
const mark = (i: number, status: string, version = 1) => student(i, { record: { status, note: null, version, marked_by: { full_name: "Hệ thống" }, marked_at: new Date(NOW).toISOString() } });
const crow = (i: number, over: Record<string, unknown> = {}) => ({ id: `00000000-0000-7000-8000-0000000008${String(i).padStart(2, "0")}`, window_id: WID, round: 1, student: { id: sid(i), full_name: `Sinh Viên ${String(i).padStart(2, "0")}`, student_code: `B22DCCN${100 + i}` }, created_at: "2026-10-07T00:03:00.000Z", channel: "WEB", assurance: 3, flags: [], cleared: false, ...over });

type Calls = { absent: number; clear: string[]; opened: number; puts: string[]; patch: string[] };
async function setup(page: Page, context: BrowserContext, o: { selfCheckin?: boolean; windows?: unknown[]; rows?: unknown[]; grid?: unknown; put?: (r: import("@playwright/test").Route) => Promise<void> | void } = {}) {
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  const calls: Calls = { absent: 0, clear: [], opened: 0, puts: [], patch: [] };
  await attApi(page, { grid: o.grid, h: o.put ? { "PUT attendance": (r) => o.put!(r) } : undefined });
  await page.route(`${BASE}`, (r) => r.fulfill(json({ id: COURSE, class_code: "761988", settings: { escalation_threshold: "0.80", version: 1 }, attendance: { ...policy, self_checkin: o.selfCheckin ?? true } })));
  await page.route(`${BASE}/sessions/${SESSION}/checkin-windows`, (r) => {
    if (r.request().method() === "POST") {
      calls.opened++;
      return r.fulfill(json({ id: WID, round: 1, closes_at: new Date(NOW + 600_000).toISOString(), rotate_seconds: 10 }, 201));
    }
    return r.fulfill(json({ items: o.windows ?? [] }));
  });
  await page.route(`${BASE}/sessions/${SESSION}/checkins**`, (r) => r.fulfill(json({ items: o.rows ?? [], next_cursor: null })));
  await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
    calls.absent++;
    return r.fulfill(json({ marked: 28 }));
  });
  await page.route(`${BASE}/checkins/*/clear-flags`, (r) => {
    calls.clear.push(new URL(r.request().url()).pathname.split("/").at(-2)!);
    return r.fulfill(json(crow(1, { cleared: true, flags: [] })));
  });
  await page.route(`${BASE}/checkin-windows/${WID}`, (r) => {
    calls.patch.push(r.request().postData() ?? "");
    return r.fulfill(json(win({ headcount: 31 })));
  });
  await page.route(`**/api/v1/courses/${COURSE}/sessions/${SESSION}/checkin-windows/${WID}/display`, (r) => r.fulfill(err(404, "NOT_FOUND")));
  await page.goto("/attendance");
  await expect(page.locator("[data-part=student-row]")).not.toHaveCount(0);
  return calls;
}
const row = (page: Page, i: number) => page.locator(`[data-part=student-row][data-student-id="${sid(i)}"]`);
const desktopOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "desktop", "đo một lần");

for (const width of [1440, 375]) {
  test(`S05-2/3 @${width}: một dock, đúng nút theo năm trạng thái của vòng`, async ({ page, context }, info) => {
    desktopOnly(info);
    await page.setViewportSize({ width, height: 900 });
    const closed = win({ closed_at: new Date(NOW - 1000).toISOString() });
    const roster = students(60);
    roster[0] = mark(1, "LATE");
    roster[1] = mark(2, "ABSENT");
    roster[2] = mark(3, "EXCUSED");
    const grid = gridBody(2, roster);
    const cases = [
      { options: { selfCheckin: false, grid }, primary: "Lưu điểm danh", save: "primary", counts: "58 có mặt · 2 vắng" },
      { options: { grid }, primary: "Mở điểm danh", save: "secondary", counts: "58 có mặt · 2 vắng" },
      { options: { windows: [win()], grid }, primary: null, save: "secondary", counts: "1 có mặt · 2 vắng · 57 chưa" },
      { options: { windows: [closed], grid }, primary: "Lưu điểm danh", save: "primary", counts: "1 có mặt · 2 vắng · 57 chưa" },
      { options: { grid: gridBody(2, roster, new Date(NOW).toISOString()) }, primary: "Mở điểm danh", save: "secondary", counts: "58 có mặt · 2 vắng", done: true },
    ];
    for (const c of cases) {
      await setup(page, context, c.options);
      const dock = page.locator("[data-part=att-save-bar]");
      const header = page.locator("[data-ep-page-header]");
      await expect(dock).toHaveCount(1);
      await expect(dock).toBeInViewport();
      await expect(header.getByRole("button", { name: /^(Mở|Lưu) điểm danh/ })).toHaveCount(0);
      const primary = dock.locator('[data-variant="primary"]');
      if (c.primary) await expect(primary).toHaveAccessibleName(new RegExp(`^${c.primary}`));
      else {
        await expect(primary).toHaveCount(0);
        await expect(page.locator("[data-part=window-line]").getByRole("button", { name: "Đóng", exact: true })).toBeVisible();
      }
      const save = dock.getByRole("button", { name: c.done ? /^Đã lưu/ : /^Lưu điểm danh/ });
      await expect(save).toHaveAttribute("data-variant", c.save);
      if (c.done) await expect(save).toBeDisabled();
      if (width === 375) await expect(save).toHaveAccessibleName(`${c.done ? "Đã lưu" : "Lưu điểm danh"} · ${c.counts}`);
      await expect(page.locator("[data-part=att-save-state]")).toHaveCount(1);
      expect((await measureFrame(page, { wide: width === 1440 })).devs.filter((d) => d.code === "H6")).toEqual([]);
    }
  });
}

test("S05-5: màu ô chọn và tên trạng thái khớp; ô Buổi cách lưới 12 px ở 1440 và 375", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page, context, { grid: gridBody(2, [mark(1, "PRESENT"), mark(2, "LATE"), mark(3, "ABSENT"), mark(4, "EXCUSED")]) });
  const red = await rgbOf(page, "var(--ep-red)");
  const ink = await rgbOf(page, "var(--ep-ink)");
  const palette = await page.locator("[data-part=attendance-grid] input:checked:visible")
    .evaluateAll((inputs) => inputs.map((input) => getComputedStyle(input).backgroundColor));
  expect(await Promise.all(palette.map((css) => rgbOf(page, css)))).toEqual([ink, red, red, red]);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const picker = (await page.getByRole("combobox", { name: "Buổi", exact: true }).boundingBox())!;
    const grid = (await page.locator("[data-part=attendance-grid]").boundingBox())!;
    expect(grid.y - picker.y - picker.height, `${width}px`).toBeCloseTo(12, 0);
  }
  const statuses = page.locator("[data-part=att-status]:visible");
  for (const i of [1, 2, 3]) {
    const css = await statuses.nth(i).evaluate((el) => getComputedStyle(el).color);
    expect(await rgbOf(page, css)).toBe(red);
  }
});

test("S05-4 @375: mất mạng không giấu lối mở vòng đầu; mở lúc đang gửi và Back không mất ô", async ({ page, context }, info) => {
  desktopOnly(info);
  await page.setViewportSize({ width: 375, height: 812 });
  const hold = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const applied = Promise.withResolvers<void>();
  const courseGrid = gridBody(2, students(3));
  const calls = await setup(page, context, { grid: courseGrid, put: async (r) => {
    started.resolve();
    await hold.promise;
    courseGrid.students[0] = mark(1, "ABSENT");
    await r.fulfill(json({ records: [{ student_id: sid(1), status: "ABSENT", version: 1 }], done_at: null }));
    applied.resolve();
  } });
  const dock = page.locator("[data-part=att-save-bar]");
  const open = dock.getByRole("button", { name: "Mở điểm danh", exact: true });
  const studentOne = page.locator(`[data-part=att-row][data-student-id="${sid(1)}"]`);
  try {
    await context.setOffline(true);
    await studentOne.getByRole("button").first().click();
    await page.getByRole("radio", { name: "Vắng", exact: true }).click();
    await expect(dock.getByRole("status")).toHaveText("Chờ mạng · 1 thay đổi");
    await expect(open).toBeEnabled();
    await context.setOffline(false);
    await started.promise;
    await expect(dock.getByRole("status")).toHaveText("Đang lưu…");
    await expect(open).toBeEnabled();
    await open.click();
    await expect(page).toHaveURL(new RegExp(`/attendance/display\\?course=${COURSE}&session=${SESSION}$`));
    expect(calls.opened).toBe(1);
  } finally {
    hold.resolve();
  }
  await applied.promise;
  await page.goBack();
  await expect(studentOne.locator("[data-part=att-status]")).toHaveText("Vắng");
});

test("attendance checkin: lớp chưa mở cửa sổ → «Mở điểm danh» tạo cửa sổ rồi sang màn chiếu; lưới vẫn «Có mặt» mặc định", async ({ page, context }, info) => {
  desktopOnly(info);
  const calls = await setup(page, context);
  await expect(page.locator("[data-part=window-line]")).toHaveCount(0);
  await expect(row(page, 1).getByRole("radio", { name: "Có mặt — Sinh Viên 01", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Mở điểm danh" }).click();
  await expect(page).toHaveURL(new RegExp(`/attendance/display\\?course=${COURSE}&session=${SESSION}$`));
  expect(calls.opened).toBe(1);
});

test("attendance checkin: cửa sổ đang mở — dòng «Đang mở · k/n · còn», ô trống + «Chưa điểm danh», «Điểm danh lúc», chip cờ ≤ 2 rồi +n, «Đã xem», lọc «Cần xem»", async ({ page, context }, info) => {
  desktopOnly(info);
  const list = [mark(1, "PRESENT"), mark(2, "PRESENT"), ...students(30).slice(2).map((s, i) => student(i + 3))];
  const flagged = [
    crow(1, { flags: [{ code: "DEVICE_SHARED", label: "Máy dùng chung" }, { code: "GEO_OUT", label: "Ngoài vùng" }, { code: "TOKEN_LATE", label: "Mã cũ" }], channel: "CODE", assurance: 1 }),
    crow(2),
    crow(3, { channel: "CODE", assurance: 1 }),
  ];
  const calls = await setup(page, context, { windows: [win()], rows: flagged, grid: gridBody(2, list) });
  const line = page.locator("[data-part=window-line]");
  await expect(line).toContainText("Đang mở");
  await expect(page.locator("[data-part=window-count]")).toHaveText("· 3/30");
  await expect(line).toContainText("còn 10:00");
  await expect(line.getByRole("link", { name: "Mở màn chiếu" })).toHaveAttribute("href", `/attendance/display?course=${COURSE}&session=${SESSION}`);
  // hàng chưa điểm danh: ô trống, không mặc định Có mặt
  await expect(row(page, 5)).toContainText("Chưa điểm danh");
  for (const label of ["Có mặt", "Muộn", "Vắng phép", "Vắng"]) await expect(row(page, 5).getByRole("radio", { name: `${label} — Sinh Viên 05`, exact: true })).not.toBeChecked();
  // hàng đã quét: giờ + chip
  const r1 = row(page, 1).locator("[data-part=checkin-meta]");
  await expect(r1).toContainText("Điểm danh lúc 07:03");
  await expect(r1).toContainText("Máy dùng chung");
  await expect(r1).toContainText("Ngoài vùng");
  await expect(r1).not.toContainText("Mã cũ"); // chỉ 2 chip rồi +n
  await expect(r1).toContainText("+3");
  const r3 = row(page, 3).locator("[data-part=checkin-meta]");
  await expect(r3).toContainText("Chưa xác minh · Nhập mã");
  await expect(r3).not.toContainText("Đã xem"); // không cờ ⇒ không có «Đã xem»
  await expect(row(page, 2).locator("[data-part=checkin-meta]")).not.toContainText("Đã xem");
  // lọc
  await page.getByRole("button", { name: "Cần xem (1)" }).click();
  await expect(page).toHaveURL(/filter=review/);
  await expect(page.locator("[data-part=student-row]")).toHaveCount(1);
  await r1.getByRole("button", { name: "Đã xem" }).click();
  await expect.poll(() => calls.clear.length).toBe(1);
});

// DEF-R10.8-03 (TC-AS08-20, luật 14): «Đóng» lỗi rồi tự thử lại là CÙNG một thao tác ⇒ cùng Idempotency-Key tới khi thành công.
test("attendance checkin: «Đóng» lỗi 503 rồi thử lại — mọi lượt POST …/close dùng MỘT Idempotency-Key; xong thì «Đã ghi»", async ({ page, context }, info) => {
  desktopOnly(info);
  const list = [mark(1, "PRESENT"), mark(2, "PRESENT"), ...students(30).slice(2).map((s, i) => student(i + 3))];
  const keys: string[] = [];
  await page.route(`${BASE}/checkin-windows/${WID}/close`, (r) => {
    keys.push(r.request().headers()["idempotency-key"] ?? "");
    if (keys.length < 3) return r.fulfill(err(503, "NOT_READY"));
    return r.fulfill(json({ window: win({ closed_at: new Date(NOW).toISOString() }), written: { present: 2, late: 0 }, unchecked: 28, skipped_existing: 0 }));
  });
  await setup(page, context, { windows: [win()], rows: [crow(1)], grid: gridBody(2, list) });
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(page.locator("[data-part=close-queued]")).toContainText("Chưa đóng");
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // lần tự thử lại thứ nhất (vẫn 503)
  await expect.poll(() => keys.length).toBe(2);
  await expect(page.locator("[data-part=close-queued]")).toContainText("Chưa đóng");
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // lần thứ hai: 200
  await expect.poll(() => keys.length).toBe(3);
  expect(keys.every((k) => k.length >= 8)).toBe(true);
  expect(new Set(keys).size, `khoá: ${keys.join(", ")}`).toBe(1);
});

test("attendance checkin: cửa sổ đã đóng — «Đã ghi a có mặt · b muộn · u chưa điểm danh», số đầu người, «Đánh vắng u SV» qua xác nhận", async ({ page, context }, info) => {
  desktopOnly(info);
  const list = [mark(1, "PRESENT"), mark(2, "LATE"), ...students(30).slice(2).map((s, i) => student(i + 3))];
  const closed = win({ closed_at: new Date(NOW - 1000).toISOString(), headcount: 31, over_headcount: true });
  const calls = await setup(page, context, { windows: [closed], rows: [crow(1), crow(2)], grid: gridBody(2, list) });
  const line = page.locator("[data-part=window-line]");
  await expect(page.locator("[data-part=window-summary]")).toHaveText("Đã ghi 1 có mặt · 1 muộn · 28 chưa điểm danh");
  await expect(line).toContainText("31 người trong lớp");
  // một việc một nút (§23): sau khi đóng không còn «Mở điểm danh» ở đầu trang (vòng kế tiếp nằm trong menu ⋯), «Đánh vắng u SV» chỉ ở một chỗ
  await expect(page.getByRole("button", { name: "Mở điểm danh" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Đánh vắng \d+ SV/ })).toHaveCount(1);
  await expect(page.locator("[data-part=over-headcount]")).toHaveText("Số điểm danh nhiều hơn số người đếm");
  await line.getByRole("button", { name: "Đánh vắng 28 SV chưa điểm danh" }).click();
  await expect(page.getByText("Đánh vắng 28 sinh viên?")).toBeVisible();
  await expect(page.getByText("28 sinh viên chưa điểm danh thành Vắng.")).toBeVisible();
  await page.getByRole("button", { name: "Đánh vắng", exact: true }).click();
  await expect.poll(() => calls.absent).toBe(1);
});

async function setPendingMark(page: Page, width: number, status: string) {
  if (width < 720) {
    const mobile = page.locator(`[data-part=att-row][data-student-id="${sid(1)}"]`);
    await mobile.locator("[data-att-focus]").click();
    await mobile.getByRole("radio", { name: status, exact: true }).click();
  } else {
    await row(page, 1).getByRole("radio", { name: `${status} — Sinh Viên 01`, exact: true }).check();
  }
}

async function expectMark(page: Page, width: number, studentNo: number, status: string) {
  if (width < 720) {
    await expect(page.locator(`[data-part=att-row][data-student-id="${sid(studentNo)}"] [data-part=att-status]`)).toHaveText(status);
  } else {
    await expect(row(page, studentNo).getByRole("radio", { name: `${status} — Sinh Viên 0${studentNo}`, exact: true })).toBeChecked();
  }
}

test("S05 ghép lưới @375: đánh vắng khi còn ô đang lưu, số và nút đúng ngay rồi chốt đủ", async ({ page, context }, info) => {
  desktopOnly(info);
  const width = 375;
  await page.setViewportSize({ width, height: 812 });
  const ack = Promise.withResolvers<void>();
  const sent: Array<{ complete: boolean; records: Array<{ student_id: string; status: string; version: number }> }> = [];
  const initial = [mark(1, "PRESENT"), student(2), student(3)];
  let bulk = false;
  await setup(page, context, {
    windows: [win({ closed_at: new Date(NOW - 1_000).toISOString() })],
    grid: gridBody(2, initial),
    put: async (r) => {
      const body = r.request().postDataJSON();
      sent.push(body);
      if (!body.complete) await ack.promise;
      return r.fulfill(json({ records: body.records.map((record: { version?: number }) => ({ ...record, version: (record.version ?? 0) + 1 })), done_at: body.complete ? new Date(NOW).toISOString() : null }));
    },
  });
  await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => r.request().method() === "GET"
    ? r.fulfill(json(gridBody(2, bulk ? [initial[0], mark(2, "ABSENT"), mark(3, "ABSENT")] : initial))) : r.fallback());
  await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
    bulk = true;
    return r.fulfill(json({ marked: 2 }));
  });
  const save = page.locator("[data-part=att-save-bar]");
  try {
    await setPendingMark(page, width, "Muộn");
    await expect.poll(() => sent.length).toBe(1);
    await expect(save.getByRole("button", { name: "Lưu điểm danh · 1 có mặt · 0 vắng · 2 chưa", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Đánh vắng 2 SV chưa điểm danh", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Đánh vắng", exact: true }).click();
    await expectMark(page, width, 2, "Vắng");
    await expectMark(page, width, 3, "Vắng");
    await expectMark(page, width, 1, "Muộn");
    await expect(page.locator("[data-part=window-summary]")).toHaveText("Đã ghi 0 có mặt · 1 muộn · 0 chưa điểm danh");
    await expect(page.getByRole("button", { name: /^Đánh vắng \d/ })).toHaveCount(0);
    await save.getByRole("button", { name: "Lưu điểm danh · 1 có mặt · 2 vắng", exact: true }).click();
  } finally {
    ack.resolve();
  }
  await expect(save.getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
  expect(sent).toEqual([
    { complete: false, records: [{ student_id: sid(1), status: "LATE", version: 1 }] },
    { complete: true, records: [
      { student_id: sid(1), status: "LATE", version: 2 },
      { student_id: sid(2), status: "ABSENT", version: 1 },
      { student_id: sid(3), status: "ABSENT", version: 1 },
    ] },
  ]);
});

for (const width of [375, 720, 1440]) {
  test(`S05 ghép lưới @${width}: đóng vòng cập nhật em tự điểm danh dù giảng viên còn ô đang lưu`, async ({ page, context }, info) => {
    desktopOnly(info);
    await page.setViewportSize({ width, height: 900 });
    const ack = Promise.withResolvers<void>();
    const initial = [mark(1, "PRESENT"), student(2)];
    const closed = win({ closed_at: new Date(NOW).toISOString() });
    let finalized = false;
    const sent: unknown[] = [];
    await setup(page, context, { windows: [win()], rows: [crow(2)], grid: gridBody(2, initial), put: async (r) => {
      const body = r.request().postDataJSON();
      sent.push(body);
      if (!body.complete) await ack.promise;
      return r.fulfill(json({ records: body.records.map((record: { version: number }) => ({ ...record, version: record.version + 1 })), done_at: body.complete ? new Date(NOW).toISOString() : null }));
    } });
    await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => r.request().method() === "GET"
      ? r.fulfill(json(gridBody(2, finalized ? [initial[0], mark(2, "PRESENT")] : initial))) : r.fallback());
    await page.route(`${BASE}/sessions/${SESSION}/checkin-windows`, (r) => r.fulfill(json({ items: [finalized ? closed : win()] })));
    await page.route(`${BASE}/checkin-windows/${WID}/close`, (r) => {
      finalized = true;
      return r.fulfill(json({ window: closed, written: { present: 1, late: 0 }, unchecked: 0, skipped_existing: 1 }));
    });
    try {
      await setPendingMark(page, width, "Vắng phép");
      await expect.poll(() => sent.length).toBe(1);
      await page.getByRole("button", { name: "Đóng", exact: true }).click();
      await expect(page.locator("[data-part=window-summary]")).toHaveText("Đã ghi 1 có mặt · 0 muộn · 0 chưa điểm danh");
      await expectMark(page, width, 2, "Có mặt");
      await expectMark(page, width, 1, "Vắng phép");
      await expect(page.getByRole("button", { name: /^Đánh vắng \d/ })).toHaveCount(0);
    } finally {
      ack.resolve();
    }
    const save = page.locator("[data-part=att-save-bar]");
    await expect(save.getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
    await save.getByRole("button", { name: /^Lưu điểm danh/ }).click();
    await expect(save.getByRole("button", { name: /^Đã lưu/ })).toBeDisabled();
    expect(sent).toEqual([
      { complete: false, records: [{ student_id: sid(1), status: "EXCUSED", version: 1 }] },
      { complete: true, records: [
        { student_id: sid(1), status: "EXCUSED", version: 2 },
        { student_id: sid(2), status: "PRESENT", version: 1 },
      ] },
    ]);
  });
}

test("S05 ghép lưới: GET cũ về sau PUT vẫn nhận hàng mới nhưng không kéo lùi phiên bản đã lưu", async ({ page, context }, info) => {
  desktopOnly(info);
  const ack = Promise.withResolvers<void>();
  const staleGet = Promise.withResolvers<void>();
  const getStarted = Promise.withResolvers<void>();
  const initial = [mark(1, "PRESENT"), student(2)];
  let bulk = false;
  const sent: Array<{ records: Array<{ student_id: string; status: string; version: number }> }> = [];
  await setup(page, context, { windows: [win({ closed_at: new Date(NOW - 1_000).toISOString() })], grid: gridBody(2, initial), put: async (r) => {
    const body = r.request().postDataJSON();
    sent.push(body);
    if (sent.length === 1) await ack.promise;
    return r.fulfill(json({ records: body.records.map((record: { version: number }) => ({ ...record, version: record.version + 1 })), done_at: null }));
  } });
  await page.route(`${BASE}/sessions/${SESSION}/attendance`, async (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    if (!bulk) return r.fulfill(json(gridBody(2, initial)));
    getStarted.resolve();
    await staleGet.promise;
    return r.fulfill(json(gridBody(2, [initial[0], mark(2, "ABSENT")])));
  });
  await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
    bulk = true;
    return r.fulfill(json({ marked: 1 }));
  });
  const one = row(page, 1);
  try {
    await one.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
    await expect.poll(() => sent.length).toBe(1);
    await page.getByRole("button", { name: "Đánh vắng 1 SV chưa điểm danh", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Đánh vắng", exact: true }).click();
    await getStarted.promise;
    ack.resolve();
    await expect(page.locator("[data-part=att-save-state]")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
    staleGet.resolve();
    await expect(row(page, 2).getByRole("radio", { name: "Vắng — Sinh Viên 02", exact: true })).toBeChecked();
    await expect(one.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true })).toBeChecked();
    await one.getByRole("radio", { name: "Vắng phép — Sinh Viên 01", exact: true }).check();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toEqual({ complete: false, records: [{ student_id: sid(1), status: "EXCUSED", version: 2 }] });
  } finally {
    ack.resolve();
    staleGet.resolve();
  }
});

async function expectOriginalExcusedDraft(page: Page) {
  const draft = await page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key) ?? "{}").dirty?.[id], {
    key: `ep:draft:00000000-0000-7000-8000-0000000000a0:attendance:v2:${COURSE}:${SESSION}`,
    id: sid(1),
  });
  expect(draft).toMatchObject({ kind: "mark", status: "EXCUSED", version: 1 });
}

for (const outcome of ["PUT v2 về muộn", "409 v2 đã cũ", "sửa tiếp khi PUT v2 đang bay"] as const) {
  test(`S05 ghép lưới: ${outcome}, không bỏ bản v3 hoặc vượt qua 409`, async ({ page, context }, info) => {
    desktopOnly(info);
    const rejected = outcome === "409 v2 đã cũ";
    const editWhilePending = outcome === "sửa tiếp khi PUT v2 đang bay";
    const ack = Promise.withResolvers<void>();
    const initial = [mark(1, "PRESENT"), student(2)];
    let bulk = false;
    const sent: unknown[] = [];
    await setup(page, context, { windows: [win({ closed_at: new Date(NOW).toISOString() })], grid: gridBody(2, initial), put: async (r) => {
      sent.push(r.request().postDataJSON());
      if (sent.length > 1) {
        if (editWhilePending) {
          const c = conflict(1, "LATE", "ABSENT");
          return r.fulfill(json({ code: "VERSION_CONFLICT", message: "Xung đột", details: { conflicts: [{ ...c, current: { ...c.current, version: 3 } }] } }, 409));
        }
        return r.fulfill(json({ records: [{ student_id: sid(1), status: "LATE", version: 4 }], done_at: null }));
      }
      await ack.promise;
      return rejected
        ? r.fulfill(json({ code: "VERSION_CONFLICT", message: "Xung đột", details: { conflicts: [conflict(1, "EXCUSED", "LATE")] } }, 409))
        : r.fulfill(json({ records: [{ student_id: sid(1), status: "EXCUSED", version: 2 }], done_at: null }));
    } });
    const status3 = rejected ? "EXCUSED" : "ABSENT";
    await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => r.request().method() === "GET"
      ? r.fulfill(json(gridBody(2, bulk ? [mark(1, status3, 3), mark(2, "ABSENT")] : initial))) : r.fallback());
    await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
      bulk = true;
      return r.fulfill(json({ marked: 1 }));
    });
    const one = row(page, 1);
    const theirs = one.getByRole("button", { name: "Lấy của Thầy Nam", exact: true });
    try {
      await one.getByRole("radio", { name: "Vắng phép — Sinh Viên 01", exact: true }).check();
      await expect.poll(() => sent.length).toBe(1);
      if (rejected) {
        ack.resolve();
        await expect(theirs).toBeVisible();
      }
      await page.getByRole("button", { name: "Đánh vắng 1 SV chưa điểm danh", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Đánh vắng", exact: true }).click();
      await expectMark(page, 1440, 2, "Vắng");
      await expectMark(page, 1440, 1, "Vắng phép");
      if (editWhilePending) await one.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
      ack.resolve();
      if (editWhilePending) {
        await expect(theirs).toBeVisible();
        expect(sent).toEqual([
          { complete: false, records: [{ student_id: sid(1), status: "EXCUSED", version: 1 }] },
          { complete: false, records: [{ student_id: sid(1), status: "LATE", version: 2 }] },
        ]);
        await theirs.click();
        await expectMark(page, 1440, 1, "Vắng");
        return;
      }
      if (rejected) {
        const systems = one.getByRole("button", { name: "Lấy của Hệ thống", exact: true });
        await expect(systems).toBeVisible();
        await expect(theirs).toHaveCount(0);
        await expect(one.getByRole("button", { name: "Giữ của tôi", exact: true })).toBeVisible();
        await expect(page.locator("[data-part=att-save-state]")).toHaveText("Chưa lưu");
        await expectOriginalExcusedDraft(page);
        expect(sent).toHaveLength(1);
        await systems.click();
        expect(sent).toHaveLength(1);
      }
      await expect(page.locator("[data-part=att-save-state]")).not.toHaveText(/Đang lưu|Chưa lưu/);
      await expect(theirs).toHaveCount(0);
      await expectMark(page, 1440, 1, rejected ? "Vắng phép" : "Vắng");
      expect(sent).toHaveLength(1);
      await one.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
      await expect.poll(() => sent.length).toBe(2);
      expect(sent).toEqual([
        { complete: false, records: [{ student_id: sid(1), status: "EXCUSED", version: 1 }] },
        { complete: false, records: [{ student_id: sid(1), status: "LATE", version: 3 }] },
      ]);
    } finally {
      ack.resolve();
    }
  });
}

for (const latest of ["EXCUSED", "ABSENT"] as const) {
  test(`S05 ghép lưới: GET v3 (${latest}) → GET v1 → 409 v2 vẫn dùng bản và người đánh dấu v3`, async ({ page, context }, info) => {
    desktopOnly(info);
    const ack = Promise.withResolvers<void>();
    const closed = win({ closed_at: new Date(NOW).toISOString() });
    const initial = [mark(1, "PRESENT"), student(2), student(3)];
    const latestRow = student(1, { record: { ...conflict(1, "EXCUSED", latest, "Cô Lan").current, version: 3 } });
    const sent: unknown[] = [];
    let closedOnServer = false, bulk = false;
    await setup(page, context, { windows: [win()], rows: [crow(2)], grid: gridBody(2, initial), put: async (r) => {
      const body = r.request().postDataJSON();
      sent.push(body);
      if (sent.length > 1) return r.fulfill(json({ records: body.records.map((record: object) => ({ ...record, version: 4 })), done_at: null }));
      await ack.promise;
      return r.fulfill(json({ code: "VERSION_CONFLICT", message: "Xung đột", details: { conflicts: [conflict(1, "EXCUSED", "LATE")] } }, 409));
    } });
    await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => {
      if (r.request().method() !== "GET") return r.fallback();
      if (bulk) return r.fulfill(json(gridBody(2, [initial[0], mark(2, "PRESENT"), mark(3, "ABSENT")])));
      return r.fulfill(json(gridBody(2, closedOnServer ? [latestRow, mark(2, "PRESENT"), initial[2]] : initial)));
    });
    await page.route(`${BASE}/sessions/${SESSION}/checkin-windows`, (r) => r.fulfill(json({ items: [closedOnServer ? closed : win()] })));
    await page.route(`${BASE}/checkin-windows/${WID}/close`, (r) => {
      closedOnServer = true;
      return r.fulfill(json({ window: closed, written: { present: 1, late: 0 }, unchecked: 1, skipped_existing: 1 }));
    });
    await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
      bulk = true;
      return r.fulfill(json({ marked: 1 }));
    });
    const one = row(page, 1);
    try {
      await one.getByRole("radio", { name: "Vắng phép — Sinh Viên 01", exact: true }).check();
      await expect.poll(() => sent.length).toBe(1);
      await page.getByRole("button", { name: "Đóng", exact: true }).click();
      await expectMark(page, 1440, 2, "Có mặt");
      await page.getByRole("button", { name: "Đánh vắng 1 SV chưa điểm danh", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Đánh vắng", exact: true }).click();
      await expectMark(page, 1440, 3, "Vắng");
      const rejected = page.waitForResponse((r) => r.request().method() === "PUT" && r.status() === 409);
      ack.resolve();
      await rejected;
      if (latest === "EXCUSED") {
        const theirs = one.getByRole("button", { name: "Lấy của Cô Lan", exact: true });
        await expect(theirs).toBeVisible();
        await expect(one.getByRole("button", { name: "Lấy của Thầy Nam", exact: true })).toHaveCount(0);
        await expect(one.getByRole("button", { name: "Giữ của tôi", exact: true })).toBeVisible();
        await expect(page.locator("[data-part=att-save-state]")).toHaveText("Chưa lưu");
        await expectOriginalExcusedDraft(page);
        expect(sent).toHaveLength(1);
        await theirs.click();
        expect(sent).toHaveLength(1);
        await expect(page.locator("[data-part=att-save-state]")).not.toHaveText(/Đang lưu|Chưa lưu/);
        await expect(one.getByRole("button", { name: "Giữ của tôi", exact: true })).toHaveCount(0);
        await expectMark(page, 1440, 1, "Vắng phép");
        await one.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
      } else {
        await expect(one.getByRole("button", { name: "Lấy của Cô Lan", exact: true })).toBeVisible();
        await expect(one.getByRole("button", { name: "Lấy của Thầy Nam", exact: true })).toHaveCount(0);
        await one.getByRole("button", { name: "Giữ của tôi", exact: true }).click();
      }
      await expect.poll(() => sent.length).toBe(2);
      expect(sent[1]).toEqual({ complete: false, records: [{ student_id: sid(1), status: latest === "EXCUSED" ? "LATE" : "EXCUSED", version: 3 }] });
    } finally {
      ack.resolve();
    }
  });
}

test("S05 ghép lưới: một +1 không bị đếm đôi trước và sau phản hồi POST; Hoàn tác xóa đúng sự kiện", async ({ page, context }, info) => {
  desktopOnly(info);
  const ack = Promise.withResolvers<void>();
  const closed = win({ closed_at: new Date(NOW).toISOString() });
  const initial = [mark(1, "PRESENT"), student(2), student(3)];
  let finalized = false, bulk = false, speaks = 0, deletes = 0;
  await setup(page, context, { windows: [win()], rows: [crow(2)], grid: gridBody(2, initial) });
  await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => r.request().method() === "GET"
    ? r.fulfill(json(gridBody(2, [{ ...initial[0], speak_count: speaks }, finalized ? mark(2, "PRESENT") : initial[1], bulk ? mark(3, "ABSENT") : initial[2]]))) : r.fallback());
  await page.route(`${BASE}/sessions/${SESSION}/checkin-windows`, (r) => r.fulfill(json({ items: [finalized ? closed : win()] })));
  await page.route(`${BASE}/checkin-windows/${WID}/close`, (r) => {
    finalized = true;
    return r.fulfill(json({ window: closed, written: { present: 1, late: 0 }, unchecked: 1, skipped_existing: 1 }));
  });
  await page.route(`${BASE}/sessions/${SESSION}/absent-unchecked`, (r) => {
    bulk = true;
    return r.fulfill(json({ marked: 1 }));
  });
  await page.route(`${BASE}/participation`, async (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    speaks++;
    await ack.promise;
    return r.fulfill(json({ id: "speak-1" }, 201));
  });
  await page.route(`${BASE}/participation/speak-1`, (r) => {
    if (r.request().method() !== "DELETE") return r.fallback();
    speaks--;
    deletes++;
    return r.fulfill({ ...json({}), status: 204, body: "" });
  });
  const one = row(page, 1);
  const tally = one.locator("[data-part=speak-count]");
  try {
    await one.getByRole("button", { name: /^Ghi phát biểu/ }).click();
    await expect(tally).toHaveText(/^\+1\b/);
    await expect.poll(() => speaks).toBe(1);
    await page.getByRole("button", { name: "Đóng", exact: true }).click();
    await expectMark(page, 1440, 2, "Có mặt");
    await expect(tally).toHaveText(/^\+1\b/);
    ack.resolve();
    await expect(page.locator("[data-part=att-save-state]")).toHaveText(/^Đã lưu /);
    await page.getByRole("button", { name: "Đánh vắng 1 SV chưa điểm danh", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Đánh vắng", exact: true }).click();
    await expectMark(page, 1440, 3, "Vắng");
    await expect(tally).toHaveText(/^\+1\b/);
    await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
    await expect(tally).toHaveCount(0);
    await expect.poll(() => deletes).toBe(1);
    expect(speaks).toBe(0);
  } finally {
    ack.resolve();
  }
});

test("attendance checkin: Lưu điểm danh bị 422 CHECKIN_UNRESOLVED → cảnh báo vàng đầu panel + nút đánh vắng; không gửi hàng ô trống; ô đã sửa còn nguyên", async ({ page, context }, info) => {
  desktopOnly(info);
  const list = [mark(1, "PRESENT"), ...students(30).slice(1).map((s, i) => student(i + 2))];
  let body = "";
  await setup(page, context, {
    windows: [win({ closed_at: new Date(NOW - 1000).toISOString() })],
    rows: [crow(1)],
    grid: gridBody(2, list),
    put: (r) => {
      body = r.request().postData() ?? "";
      return r.fulfill(json({ code: "CHECKIN_UNRESOLVED", message: "m", trace_id: "b".repeat(32), details: { count: 29 } }, 422));
    },
  });
  await page.getByLabel(/Bảng điểm danh/).focus();
  await row(page, 1).getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
  await page.getByRole("button", { name: /Lưu điểm danh/ }).first().click();
  await expect(page.getByText("Còn 29 sinh viên chưa điểm danh", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đánh vắng 29 SV chưa điểm danh" })).toHaveCount(1); // nút ở cảnh báo, dòng cửa sổ không lặp lại
  const records = (JSON.parse(body) as { records: Array<{ student_id: string }> }).records;
  expect(records.map((x) => x.student_id)).toEqual([sid(1)]); // 29 ô trống không gửi
  await expect(row(page, 1).getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true })).toBeChecked();
});

test("S05: 422 khi đã rời buổi vẫn báo Chưa lưu; sửa tay ô còn thiếu rồi chốt đủ", async ({ page, context }, info) => {
  desktopOnly(info);
  const release = Promise.withResolvers<void>();
  const attempted = Promise.withResolvers<void>();
  const submitted: Array<{ complete: boolean; records: Array<{ student_id: string; status: string }> }> = [];
  await setup(page, context, {
    windows: [win({ closed_at: new Date(NOW - 1000).toISOString() })],
    grid: gridBody(2, [mark(1, "PRESENT"), student(2)]),
    put: async (r) => {
      const body = r.request().postDataJSON();
      submitted.push(body);
      if (submitted.length === 1) {
        attempted.resolve();
        await release.promise;
        return r.fulfill(json({ code: "CHECKIN_UNRESOLVED", message: "Còn ô chưa điểm danh", details: { count: 1 } }, 422));
      }
      return r.fulfill(json({ done_at: new Date(NOW).toISOString(), records: body.records.map((record: object) => ({ ...record, version: 2 })) }));
    },
  });
  await page.route(`${BASE}/sessions/${sessionRow(1).id}/attendance`, (r) => r.fulfill(json(gridBody(1))));
  await page.route(`${BASE}/sessions/${sessionRow(1).id}/checkin-windows`, (r) => r.fulfill(json({ items: [] })));
  const save = page.locator("[data-part=att-save-bar]");
  const picker = page.getByRole("combobox", { name: "Buổi", exact: true });
  await row(page, 1).getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
  await save.getByRole("button", { name: "Lưu điểm danh" }).click();
  try {
    await attempted.promise;
    await picker.selectOption(sessionRow(1).id);
    await expect(page.getByRole("table", { name: /^Điểm danh buổi 1/ })).toBeVisible();
  } finally {
    release.resolve();
  }
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage)
    .some((k) => k.includes(":attendance:") && localStorage.getItem(k)?.includes('"unresolved":1')))).toBe(true);
  await picker.selectOption(SESSION);
  await expect(save.getByRole("status")).toHaveText("Chưa lưu");
  await expect(page.getByText("Còn 1 sinh viên chưa điểm danh", { exact: true })).toBeVisible();
  await expect(row(page, 1).getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true })).toBeChecked();
  await expect(picker).toHaveValue(SESSION);
  await row(page, 2).getByRole("radio", { name: "Có mặt — Sinh Viên 02", exact: true }).check();
  await save.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(save.getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
  const completions = submitted.filter((r) => r.complete);
  expect(completions).toHaveLength(2);
  expect(completions[1].records).toEqual([
    expect.objectContaining({ student_id: sid(1), status: "LATE" }),
    expect.objectContaining({ student_id: sid(2), status: "PRESENT" }),
  ]);
});

for (const missing of [0, 1]) {
  test(`S05 review 2: tải lại sau 422, lưới mới còn ${missing} ô trống`, async ({ page, context }, info) => {
    desktopOnly(info);
    const submitted: Array<{ complete: boolean; records: Array<{ student_id: string }> }> = [];
    let remaining = 2;
    await setup(page, context, {
      windows: [win({ closed_at: new Date(NOW - 1000).toISOString() })],
      put: (r) => {
        const body = r.request().postDataJSON();
        submitted.push(body);
        return remaining ? r.fulfill(json({ code: "CHECKIN_UNRESOLVED", message: "m", details: { count: remaining } }, 422)) :
          r.fulfill(json({ done_at: new Date(NOW).toISOString(), records: body.records.map((r: object) => ({ ...r, version: 2 })) }));
      },
    });
    await page.route(`${BASE}/sessions/${SESSION}/attendance`, (r) => r.request().method() === "GET" ? r.fulfill(json(gridBody(2, [
      mark(1, "PRESENT"), remaining === 2 ? student(2) : mark(2, "PRESENT"), remaining ? student(3) : mark(3, "LATE"),
    ]))) : r.fallback());
    await page.reload();
    const dock = page.locator("[data-part=att-save-bar]");
    const save = dock.getByRole("button", { name: "Lưu điểm danh" });
    await save.click();
    await expect(page.getByText("Còn 2 sinh viên chưa điểm danh", { exact: true })).toBeVisible();
    remaining = missing;
    await page.reload();
    await expect(dock.getByRole("status")).toHaveText("Chưa lưu");
    await expect(page.getByText("Còn 2 sinh viên chưa điểm danh", { exact: true })).toHaveCount(0);
    expect(submitted).toHaveLength(1);
    if (missing) {
      await expect(page.getByText("Còn 1 sinh viên chưa điểm danh", { exact: true })).toBeVisible();
      await expect(save).toBeDisabled();
    } else {
      await expect(page.getByText(/Còn \d sinh viên chưa điểm danh/)).toHaveCount(0);
      await expect(save).toBeEnabled();
      await save.click();
      await expect(dock.getByRole("status")).toHaveText(/^Đã lưu \d{2}:\d{2}$/);
      expect(submitted).toHaveLength(2);
      expect(submitted[1]).toMatchObject({ complete: true });
      expect(submitted[1].records.map((r) => r.student_id)).toEqual([sid(1), sid(2), sid(3)]);
    }
  });
}

// D-AS-05: ở 375 cảnh báo «Còn N sinh viên chưa điểm danh» không bị nút ép xuống từng chữ: chữ tối đa 2 dòng, nút nằm DƯỚI chữ và dàn hết bề rộng khối.
test("attendance checkin 375: cảnh báo CHECKIN_UNRESOLVED — chữ ≤ 2 dòng, nút Đánh vắng xếp dưới, full-width, không tràn ngang", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile", "đo ở di động");
  await setup(page, context, {
    windows: [win({ closed_at: new Date(NOW - 1000).toISOString() })],
    rows: [crow(1)],
    grid: gridBody(2, [mark(1, "PRESENT"), ...students(30).slice(1).map((s, i) => student(i + 2))]),
    put: (r) => r.fulfill(json({ code: "CHECKIN_UNRESOLVED", message: "m", trace_id: "b".repeat(32), details: { count: 29 } }, 422)),
  });
  await page.getByRole("button", { name: /Lưu điểm danh/ }).first().click();
  const text = page.getByText("Còn 29 sinh viên chưa điểm danh", { exact: true });
  await expect(text).toBeVisible();
  const btn = page.getByRole("button", { name: "Đánh vắng 29 SV chưa điểm danh" }).first();
  const [t, b, n] = [await text.boundingBox(), await btn.boundingBox(), await page.getByRole("status").filter({ has: text }).boundingBox()];
  expect(t!.height).toBeLessThanOrEqual(2 * 22);
  expect(b!.y).toBeGreaterThanOrEqual(t!.y + t!.height);
  expect(b!.width).toBeGreaterThanOrEqual(n!.width * 0.8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

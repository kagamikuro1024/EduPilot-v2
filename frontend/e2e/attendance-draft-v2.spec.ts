import { expect, test, type Page } from "@playwright/test";
import { attApi, conflict, COURSE, err, gridBody, json, NOW, sessionRow, sid, student } from "./support/att-fixtures";
import { asDemo } from "./support/session";

test("P-11-345: cùng buổi chỉ một tab ghi, đổi buổi và nhận lại khóa phải GET mới", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "máy tính có bảng và phím chấm nhanh");
  await asDemo(context, "teacher");
  const second = await context.newPage();
  await Promise.all([page.clock.setFixedTime(NOW), second.clock.setFixedTime(NOW)]);
  const a = await attApi(page);
  const b = await attApi(second);
  const mark = (p: typeof page) => p.locator(`[data-part=student-row][data-student-id="${sid(1)}"]`).getByRole("radio", { name: /^Vắng — / });
  const first = `/attendance?session=${sessionRow(2).id}`;
  await page.goto(first);
  await expect(mark(page)).toBeEnabled();
  await expect(page.getByRole("button", { name: "Lưu điểm danh" })).toBeEnabled();
  await second.goto(first);
  await expect(second.getByRole("status").filter({ hasText: "Chỉ xem" })).toBeVisible();
  await expect(second.getByRole("button", { name: "Lưu điểm danh" })).toBeDisabled();
  await expect(mark(second)).toBeDisabled();
  await second.keyboard.press("4");
  await expect(mark(second)).not.toBeChecked();
  expect(b.puts()).toHaveLength(0);

  await second.getByRole("combobox", { name: "Buổi", exact: true }).selectOption(sessionRow(1).id);
  await mark(second).check();
  await expect.poll(() => b.puts().length).toBe(1);
  expect(b.puts()[0].path).toContain(sessionRow(1).id);
  expect(a.puts()).toHaveLength(0);

  await second.getByRole("combobox", { name: "Buổi", exact: true }).selectOption(sessionRow(2).id);
  await expect(second.getByRole("status").filter({ hasText: "Chỉ xem" })).toBeVisible();
  const gets = () => b.calls.filter((c) => c.method === "GET" && c.path.endsWith(`/${sessionRow(2).id}/attendance`)).length;
  const before = gets();
  await page.close();
  await expect(second.getByRole("button", { name: "Lưu điểm danh" })).toBeEnabled();
  expect(gets()).toBeGreaterThan(before);
});

const uid = "00000000-0000-7000-8000-0000000000a0";
const v2 = `ep:draft:${uid}:attendance:v2:${COURSE}:${sessionRow(2).id}`;
const legacyKey = (n: number) => `ep:draft:${uid}:attendance:${COURSE}:${sessionRow(n).id}`;
const dock = (p: Page) => p.locator("[data-part=att-save-bar]");

for (const action of ["ACK", "DISCARD", "KEEP_OPEN"] as const) {
  for (const session of [2, 1]) {
    test(`P-11-345: legacy ${action}, ${session === 2 ? "cùng" : "khác"} buổi không ghi đè nháp v2`, async ({ page, context }, info) => {
      test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
      await asDemo(context, "teacher");
      await page.clock.setFixedTime(NOW);
      const old = await context.newPage();
      await old.clock.setFixedTime(NOW);
      const key = legacyKey(session);
      const api = await attApi(page, { h: { "PUT attendance": (route) => route.abort("internetdisconnected") } });
      await old.goto("/login");
      await old.evaluate(({ key, id }) => {
        localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), dirty: { [id]: { kind: "mark", status: "LATE" } } }));
      }, { key, id: sid(1) });
      await page.goto("/attendance");
      await expect(dock(page).getByRole("button", { name: "Lưu điểm danh" })).toBeEnabled();
      if (session === 2) await expect(page.getByText("Nháp cũ cần đối soát", { exact: true })).toBeVisible();
      else await expect(page.getByText("Nháp cũ cần đối soát", { exact: true })).toHaveCount(0);
      await context.setOffline(true);
      const absent = page.getByRole("radio", { name: "Vắng — Sinh Viên 02", exact: true });
      await absent.check();
      const before = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}").dirty, v2);
      expect(before).toEqual({ [sid(2)]: { kind: "mark", status: "ABSENT", version: null } });
      await old.evaluate(({ key, action }) => {
        // Tác dụng của persist/remove từ tài liệu không biết v2. Probe QC riêng chạy đúng bundle cũ.
        if (action === "ACK") localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), dirty: {} }));
        if (action === "DISCARD") localStorage.removeItem(key);
      }, { key, action });
      expect(api.puts()).toHaveLength(0);
      await context.setOffline(false);
      await page.reload();
      await expect(absent).toBeChecked();
      expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}").dirty, v2)).toEqual(before);
      await expect(page.getByRole("radio", { name: "Có mặt — Sinh Viên 01", exact: true })).toBeChecked();
    });
  }
}

test("P-11-345: kho đầy giữ lựa chọn, không gửi trước khi lưu lại thành công", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  const api = await attApi(page);
  await page.goto("/attendance");
  await expect(dock(page).getByRole("button", { name: "Lưu điểm danh" })).toBeEnabled();
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, value) {
      if (k === key) throw new DOMException("quota", "QuotaExceededError");
      return original.call(this, k, value);
    };
    window.addEventListener("ep-test-storage-restored", () => { Storage.prototype.setItem = original; }, { once: true });
  }, v2);
  const absent = page.getByRole("radio", { name: "Vắng — Sinh Viên 02", exact: true });
  await absent.check();
  await dock(page).getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(page.getByText("Chưa lưu được nháp trên thiết bị", { exact: true })).toBeVisible();
  await expect(absent).toBeChecked();
  expect(api.puts()).toHaveLength(0);
  await page.evaluate(() => window.dispatchEvent(new Event("ep-test-storage-restored")));
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect.poll(() => api.puts().length).toBe(1);
  expect(JSON.parse(api.puts()[0].body)).toMatchObject({ complete: true, records: expect.arrayContaining([{ student_id: sid(2), status: "ABSENT" }]) });
});

test("P-11-345 RL2: mất ACK phát biểu rồi tải lại vẫn một ID, không tạo lượt thứ hai", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  const written = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const events = new Set<string>();
  const sent: Array<{ id: string; key: string | undefined }> = [];
  const api = await attApi(page, { h: {
    "POST participation": async (r, commit) => {
      const id = r.request().postDataJSON().client_event_id;
      events.add(id);
      sent.push({ id, key: r.request().headers()["idempotency-key"] });
      if (sent.length === 1) {
        written.resolve();
        await release.promise;
        return r.abort().catch(() => undefined);
      }
      return commit(r);
    },
  } });
  await page.goto("/attendance");
  try {
    const speak = page.getByRole("button", { name: "Ghi phát biểu · Sinh Viên 01", exact: true });
    await speak.click();
    await written.promise;
    await page.reload();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[0].id).toBeTruthy();
    expect(sent[0].key).toBe(sent[0].id);
    expect(sent[1]).toEqual(sent[0]);
    expect(events.size).toBe(1);
    await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}").dirty, v2)).toEqual({});
    expect(api.puts()).toHaveLength(0);
  } finally {
    release.resolve();
  }
});

test("P-11-345: thiếu Web Locks chỉ đọc, không khởi tạo kho nháp", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  const api = await attApi(page);
  await page.goto("/attendance");
  const mark = page.getByRole("radio", { name: "Vắng — Sinh Viên 01", exact: true });
  await expect(mark).toBeDisabled();
  await expect(dock(page).getByRole("status")).toHaveText("Chỉ xem");
  await expect(dock(page).getByRole("button", { name: "Lưu điểm danh" })).toBeDisabled();
  await page.keyboard.press("4");
  expect(await page.evaluate((key) => localStorage.getItem(key), v2)).toBeNull();
  expect(api.puts()).toHaveLength(0);
});

test("P-11-345: đăng xuất ở tab chỉ xem hỏi một lần cho nháp cùng người từ cả hai namespace", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  const reader = await context.newPage();
  await Promise.all([page.clock.setFixedTime(NOW), reader.clock.setFixedTime(NOW)]);
  const api = await attApi(page, { h: { "PUT attendance": (r) => r.abort("internetdisconnected") } });
  const readApi = await attApi(reader);
  const other = "ep:draft:00000000-0000-7000-8000-0000000000a1:attendance:c:s";
  const clean = `ep:draft:${uid}:attendance:v2:${COURSE}:${sessionRow(3).id}`;
  const oldKey = legacyKey(2);
  await page.goto("/attendance");
  await page.getByRole("radio", { name: "Vắng — Sinh Viên 01", exact: true }).check();
  await page.evaluate(({ oldKey, other, clean, id }) => {
    const value = JSON.stringify({ savedAt: Date.now(), dirty: { [id]: { kind: "mark", status: "ABSENT" } } });
    localStorage.setItem(oldKey, value);
    localStorage.setItem(other, value);
    localStorage.setItem(clean, JSON.stringify({ savedAt: Date.now(), dirty: {} }));
  }, { oldKey, other, clean, id: sid(1) });
  await reader.goto("/attendance");
  await expect(reader.locator('[data-att-writer="read-only"]')).toBeVisible();
  const signOut = async () => {
    await reader.getByRole("button", { name: /Tài khoản|teacher|Người Thử/i }).first().click();
    await reader.getByRole("menuitem", { name: "Đăng xuất" }).click();
    await expect(reader.getByRole("dialog").getByText(/^1 thay đổi chưa lên máy chủ/)).toBeVisible();
  };
  await signOut();
  await reader.getByRole("button", { name: "Ở lại" }).click();
  const keys = [v2, oldKey, clean, other];
  const snapshot = () => reader.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), keys);
  expect((await snapshot()).every(Boolean)).toBe(true);
  await signOut();
  const anotherUsersDraft = (await snapshot())[3];
  await reader.getByRole("dialog").getByRole("button", { name: "Đăng xuất" }).click();
  await expect(reader).toHaveURL(/\/login/);
  expect(await snapshot()).toEqual([null, null, null, anotherUsersDraft]);
  await expect(page.locator('[data-att-writer="read-only"]')).toBeVisible();
  expect(readApi.puts()).toHaveLength(0);
  expect(api.puts().every((p) => p.path.includes(sessionRow(2).id))).toBe(true);
});

for (const readerPath of ["/attendance", "/"] as const) {
  test(`P-11-345: đăng xuất từ ${readerPath} giữ ứng viên legacy dù kho nguồn đã mất`, async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
    await asDemo(context, "teacher");
    const reader = await context.newPage();
    await Promise.all([page.clock.setFixedTime(NOW), reader.clock.setFixedTime(NOW)]);
    const api = await attApi(page);
    const readApi = await attApi(reader);
    const original = legacyKey(2);
    const expired = `ep:draft:${uid}:attendance:v2:${COURSE}:${sessionRow(3).id}`;
    await reader.goto("/");
    await reader.evaluate(({ original, expired, id }) => {
      const savedAt = Date.now();
      const item = { kind: "mark", status: "LATE" };
      localStorage.setItem(original, JSON.stringify({ savedAt, dirty: { [id]: item } }));
      localStorage.setItem(expired, JSON.stringify({
        savedAt, dirty: {}, legacy: [{ id, item, savedAt: savedAt - 31 * 86400_000 }],
      }));
    }, { original, expired, id: sid(1) });
    await page.goto("/attendance");
    const legacy = page.getByText("Nháp cũ cần đối soát", { exact: true });
    await expect(legacy).toBeVisible();
    if (readerPath === "/attendance") {
      await reader.goto(readerPath);
      await expect(reader.locator('[data-att-writer="read-only"]')).toBeVisible();
    }
    const dirty = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").dirty, v2);
    expect(dirty).toEqual({});
    await reader.evaluate((key) => localStorage.removeItem(key), original);
    const signOut = async () => {
      await reader.getByRole("button", { name: /Tài khoản|teacher|Người Thử/i }).first().click();
      await reader.getByRole("menuitem", { name: "Đăng xuất" }).click();
    };
    await signOut();
    const warning = reader.getByRole("dialog");
    await expect(warning.getByText(/^1 thay đổi chưa lên máy chủ/)).toBeVisible();
    await warning.getByRole("button", { name: "Ở lại" }).click();
    await legacy.click();
    await expect(page.getByText("Sinh Viên 01 · Muộn", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Đã đối soát", exact: true }).click();
    await expect(legacy).toHaveCount(0);

    await signOut();
    await expect(reader).toHaveURL(/\/login/);
    await expect(warning).toHaveCount(0);
    expect(await reader.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), [v2, original, expired])).toEqual([null, null, null]);
    expect(api.puts()).toHaveLength(0);
    expect(readApi.puts()).toHaveLength(0);
  });
}

test("P-11-345: 409 đã nhận giữ chặn sau reload dù GET v3 trùng lựa chọn", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  let rejected = false;
  const row = (status: string, version: number, name: string) => student(1, { record: {
    ...conflict(1, "EXCUSED", status, name).current, version,
  } });
  const api = await attApi(page, { h: {
    "GET attendance": (r) => r.fulfill(json(gridBody(2, [rejected ? row("EXCUSED", 3, "Cô Lan") : row("PRESENT", 1, "Thầy Nam")]))),
    "PUT attendance": (r) => {
      if (rejected) return r.fulfill(json({ records: [{ student_id: sid(1), status: "LATE", version: 4 }], done_at: null }));
      rejected = true;
      return r.fulfill(json({ code: "VERSION_CONFLICT", message: "Xung đột", details: { conflicts: [conflict(1, "EXCUSED", "ABSENT")] } }, 409));
    },
  } });
  await page.goto("/attendance");
  await page.getByRole("radio", { name: "Vắng phép — Sinh Viên 01", exact: true }).check();
  await expect(page.getByRole("button", { name: "Lấy của Thầy Nam", exact: true })).toBeVisible();
  await page.reload();
  const take = page.getByRole("button", { name: "Lấy của Cô Lan", exact: true });
  await expect(take).toBeVisible();
  await expect(page.getByRole("button", { name: "Giữ của tôi", exact: true })).toBeVisible();
  await expect(page.locator("[data-part=att-save-state]")).toHaveText("Chưa lưu");
  expect(api.puts()).toHaveLength(1);
  expect(await page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key) ?? "{}").dirty[id], { key: v2, id: sid(1) }))
    .toMatchObject({ status: "EXCUSED", version: 1 });
  await take.click();
  expect(api.puts()).toHaveLength(1);
  await page.getByRole("radio", { name: "Muộn — Sinh Viên 01", exact: true }).check();
  await expect.poll(() => api.puts().length).toBe(2);
  expect(JSON.parse(api.puts()[1].body)).toEqual({ complete: false, records: [{ student_id: sid(1), status: "LATE", version: 3 }] });
});

test("P-11-345: GET cấp quyền 500 giữ chỉ xem, Thử lại đúng một GET", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "chạy một lần theo engine");
  await asDemo(context, "teacher");
  await page.clock.setFixedTime(NOW);
  let gets = 0;
  const api = await attApi(page, { h: {
    "GET attendance": (r, pass) => ++gets === 2 ? r.fulfill(err(500, "INTERNAL_ERROR")) : pass(r),
  } });
  await page.goto("/attendance");
  await expect(page.getByText("Chưa mở được quyền ghi")).toBeVisible();
  const mark = page.getByRole("radio", { name: "Vắng — Sinh Viên 01", exact: true });
  await expect(mark).toBeDisabled();
  expect(gets).toBe(2);
  expect(await page.evaluate((key) => localStorage.getItem(key), v2)).toBeNull();
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(mark).toBeEnabled();
  expect(gets).toBe(3);
  expect(api.puts()).toHaveLength(0);
});

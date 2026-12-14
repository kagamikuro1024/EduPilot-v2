import { expect, test, type Page } from "@playwright/test";
import { attApi, COURSE, NOW, sessionRow, sid } from "./support/att-fixtures";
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

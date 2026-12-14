import { expect, test, type Page } from "@playwright/test";
import { A1, A2, COURSE, assignmentsApi, draftAssignment, j } from "./support/assignment-fixtures";
import { asDemo } from "./support/session";

const PATH = `/grading?tab=assignments&open=${A2}`;
const COURSE_2 = "00000000-0000-7000-8000-00000000c002";
const failed = j({ code: "INTERNAL", message: "INTERNAL", trace_id: "test" }, 500);
const dialog = (page: Page) => page.getByRole("dialog");
const blocked = async (page: Page) => {
  await expect(dialog(page)).toHaveCount(1);
  await expect(dialog(page).getByRole("button", { name: "Đóng", exact: true })).toBeEnabled();
  await expect(dialog(page).getByLabel("Tiêu đề")).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: /^(Xoá|Công bố bài|Lưu|Gợi ý tiêu chí)$/ })).toHaveCount(0);
};
const detailPath = (course = COURSE) => `/courses/${course}/assignments/${A2}`;

test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "ca tự đặt bề rộng"));

for (const width of [390, 1440]) for (const role of ["teacher", "ta"] as const) {
  test(`P-11-330: ${role} ${width}, mở sâu pending → lỗi → Thử lại đúng bài`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 880 });
    await asDemo(context, role);
    const hold = Promise.withResolvers<void>();
    let reads = 0;
    const api = await assignmentsApi(page, { h: { "GET assignments/:id": async (r, next) => {
      if (++reads === 1) {
        await hold.promise;
        return r.fulfill(failed);
      }
      if (reads === 2) return r.fulfill(j(draftAssignment({ id: A1 })));
      return next(r);
    } } });
    await page.goto(PATH);
    await expect(dialog(page).getByRole("group", { name: "Đang tải" })).toBeVisible();
    await blocked(page);
    hold.resolve();
    const retry = dialog(page).getByRole("button", { name: "Thử lại", exact: true });
    await expect(retry).toBeVisible();
    await expect(dialog(page).getByRole("alert")).toContainText("Có lỗi xảy ra");
    await blocked(page);
    await retry.click(); // 200 của ID khác cũng không cấp quyền sửa/xem vào bài đang mở
    await expect.poll(() => reads).toBe(2);
    await expect(retry).toBeVisible();
    await blocked(page);
    await retry.click();
    await expect(dialog(page).getByLabel("Tiêu đề")).toHaveValue(draftAssignment().title);
    if (role === "teacher") await expect(dialog(page).getByRole("button", { name: "Lưu", exact: true })).toBeEnabled();
    else await expect(dialog(page).getByLabel("Tiêu đề")).toBeDisabled();
    await expect(dialog(page).getByRole("button", { name: "Gợi ý tiêu chí" })).toBeEnabled();
    expect(api.calls.filter(c => c.method === "GET" && /\/assignments\/[^/]+$/.test(c.path)).map(c => c.path)).toEqual(Array(3).fill(detailPath()));
    expect(api.calls.filter(c => c.method !== "GET")).toEqual([]);
  });
}

for (const [width, action] of [[390, "Xoá"], [1440, "Công bố bài"]] as const) {
  test(`P-11-330: cache → GET lỗi khi đang xác nhận ${action}, giữ nháp và hỏi về version mới`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 880 });
    await asDemo(context, "teacher");
    const hold = Promise.withResolvers<void>();
    const original = draftAssignment({ version: 7 });
    const newer = { ...original, version: 8, description: "Bản khác vừa được ghi." };
    let reads = 0;
    const api = await assignmentsApi(page, { h: {
      "GET assignments/:id": async (r) => {
        const read = ++reads;
        if (read === 2) { await hold.promise; return r.fulfill(failed); }
        return r.fulfill(j(read === 1 ? original : newer));
      },
      "PUT assignments/:id": (r) => r.fulfill(j({ ...newer, ...r.request().postDataJSON(), version: 9 })),
    } });
    await page.goto(PATH);
    const mine = "Bản mô tả đang gõ, không được mất khi GET lỗi.";
    await dialog(page).getByLabel("Mô tả").fill(mine);
    await dialog(page).getByRole("button", { name: action, exact: true }).click();
    const confirm = page.getByRole("dialog", { name: action === "Xoá" ? "Xoá bài tập" : action, exact: true });
    await expect(confirm).toBeVisible();
    await page.evaluate(() => {
      for (const value of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
      }
    });
    await expect.poll(() => reads).toBe(2);
    await expect(confirm).toBeHidden();
    await expect(dialog(page).getByRole("group", { name: "Đang tải" })).toBeVisible();
    await blocked(page);
    hold.resolve();
    await expect(dialog(page).getByRole("alert")).toBeVisible();
    await blocked(page);
    expect(api.calls.filter(c => c.method !== "GET")).toEqual([]);
    await dialog(page).getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(dialog(page).getByLabel("Mô tả")).toHaveValue(mine);
    await expect(confirm).toBeHidden();
    await expect(dialog(page).getByText("Bài tập vừa được người khác sửa")).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Lưu", exact: true })).toBeDisabled();
    expect(reads).toBe(3);
    expect(api.calls.filter(c => c.method !== "GET")).toEqual([]);
    await dialog(page).getByRole("button", { name: "Giữ của tôi" }).click();
    await expect.poll(() => api.puts().length).toBe(1);
    expect(api.puts()[0].path).toBe(detailPath());
    expect(JSON.parse(api.puts()[0].body)).toMatchObject({ description: mine, version: 8 });
  });
}

test("P-11-330: ACK trễ chỉ chốt chữ A, giữ chữ B và version gốc sau GET lỗi/Thử lại", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const hold = Promise.withResolvers<void>();
  let reads = 0;
  let server = draftAssignment({ version: 7 });
  const api = await assignmentsApi(page, { h: {
    "GET assignments/:id": (r) => r.fulfill(++reads === 2 ? failed : j(server)),
    "PUT assignments/:id": async (r) => {
      const input = r.request().postDataJSON();
      await hold.promise;
      server = { ...server, ...input, version: server.version + 1 };
      return r.fulfill(j(server));
    },
  } });
  await page.goto(PATH);
  const description = dialog(page).getByLabel("Mô tả");
  await description.fill("Bản A đã gửi.");
  await dialog(page).getByRole("button", { name: "Lưu", exact: true }).click();
  await expect.poll(() => api.puts().length).toBe(1);
  expect(JSON.parse(api.puts()[0].body)).toMatchObject({ description: "Bản A đã gửi.", version: 7 });
  const mine = "Bản B gõ thêm khi A đang được lưu.";
  await description.fill(mine);
  await page.evaluate(() => {
    for (const value of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    }
  });
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  await blocked(page);
  await dialog(page).getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(description).toHaveValue(mine);
  hold.resolve();
  await expect(dialog(page).getByRole("button", { name: "Giữ của tôi" })).toBeVisible();
  await expect(description).toHaveValue(mine);
  await expect.poll(() => page.evaluate((key) => {
    const storageKey = Object.keys(localStorage).find(k => k.endsWith(key));
    return storageKey ? JSON.parse(JSON.parse(localStorage.getItem(storageKey)!).text) : null;
  }, `assignment:${COURSE}:${A2}`)).toMatchObject({ description: mine, baseVersion: 7 });
  expect(api.puts()).toHaveLength(1);
  await page.reload();
  await expect(description).toHaveValue(mine);
  await expect(dialog(page).getByRole("button", { name: "Giữ của tôi" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Giữ của tôi" }).click();
  await expect.poll(() => api.puts().length).toBe(2);
  expect(JSON.parse(api.puts()[1].body)).toMatchObject({ description: mine, version: 8 });
});

test("P-11-330: mở nháp phẳng của FE trước, chưa biết version thì không tự ghi đè", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const base = draftAssignment();
  const legacy = { title: base.title, description: "Nháp từ FE trước.", code: base.submission_code, due: "2026-12-01T14:00",
    max: "10", allowLate: false, penalty: "0", lateDays: "1", appeal: "7", channels: ["IN_APP"],
    teamsClass: "", teamsAssignment: "", answer: "", rubric: [] };
  const draftKey = `ep:draft:00000000-0000-7000-8000-0000000000a0:assignment:${COURSE}:${A2}`;
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [draftKey, JSON.stringify({ v: 1, text: JSON.stringify(legacy), savedAt: Date.now() })]);
  const api = await assignmentsApi(page);
  await page.goto(PATH);
  await expect(dialog(page).getByLabel("Mô tả")).toHaveValue(legacy.description);
  await expect(dialog(page).getByRole("button", { name: "Lưu", exact: true })).toBeDisabled();
  await expect(dialog(page).getByRole("button", { name: "Giữ của tôi" })).toBeVisible();
  expect(api.puts()).toEqual([]);
});

for (const outcome of ["201", "queued", "422"] as const) {
  test(`P-11-330: khóa form Tạo khi gửi; ${outcome} giữ đúng nháp và khóa chống trùng`, async ({ page, context }) => {
    await asDemo(context, "teacher");
    await page.clock.install();
    const first = Promise.withResolvers<void>();
    const last = Promise.withResolvers<void>();
    let attempt = 0;
    const api = await assignmentsApi(page, { h: { "POST assignments": async (r, next) => {
      if (++attempt === 1) {
        await first.promise;
        if (outcome === "queued") return r.fulfill(failed);
        if (outcome === "422") return r.fulfill(j({ code: "VALIDATION_FAILED", message: "x", trace_id: "test", details: { fields: { title: "Nhập tiêu đề khác." } } }, 422));
      } else {
        await last.promise;
      }
      return next(r);
    } } });
    await page.goto("/grading?tab=assignments");
    await page.getByRole("button", { name: "Tạo bài tập", exact: true }).click();
    const drawer = dialog(page);
    const title = "Bài tập thử P330";
    await drawer.getByLabel("Tiêu đề").fill(title);
    await drawer.getByLabel("Mã nộp thư").fill("BT330");
    await drawer.getByLabel("Hạn nộp").fill("2026-12-20T14:00");
    await drawer.getByLabel("Mô tả").fill("Mô tả đã gõ trước khi tạo.");
    await drawer.getByLabel("Tên tiêu chí 1").fill("Báo cáo đủ ý");
    await drawer.getByLabel("Điểm tiêu chí 1").fill("10");
    await drawer.getByRole("button", { name: "Tạo", exact: true }).evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click(); // cùng task, trước khi React cập nhật disabled
    });
    await expect.poll(() => api.posts().length).toBe(1);
    const locked = async () => {
      const controls = drawer.locator("input, textarea, [role=switch]");
      await expect.poll(() => controls.evaluateAll((es) => es.every(e => e.matches(":disabled")))).toBe(true);
      await expect(drawer.getByRole("button", { name: "Thêm tiêu chí" })).toHaveCount(0);
      await expect(drawer.getByRole("button", { name: "Gợi ý tiêu chí" })).toBeDisabled();
      await expect(drawer.getByRole("button", { name: "Tạo", exact: true })).toBeDisabled();
    };
    await locked();
    first.resolve();
    let resultTitle = title;
    if (outcome === "queued") {
      await expect(drawer.getByText("Mất mạng. Sẽ gửi lại khi có mạng.")).toBeVisible();
      await locked();
      await page.clock.fastForward(3_100);
      await expect.poll(() => api.posts().length).toBe(2);
      expect(api.posts()[1].body).toBe(api.posts()[0].body);
      expect(api.posts()[1].headers["idempotency-key"]).toBe(api.posts()[0].headers["idempotency-key"]);
      last.resolve();
    } else if (outcome === "422") {
      await expect(drawer.getByLabel("Tiêu đề")).toBeEnabled();
      await expect(drawer.getByLabel("Tiêu đề")).toHaveValue(title);
      await expect(drawer.getByLabel("Mô tả")).toHaveValue("Mô tả đã gõ trước khi tạo.");
      resultTitle = `${title} bản sửa`;
      await drawer.getByLabel("Tiêu đề").fill(resultTitle);
      await drawer.getByRole("button", { name: "Tạo", exact: true }).click();
      await expect.poll(() => api.posts().length).toBe(2);
      expect(api.posts()[1].headers["idempotency-key"]).not.toBe(api.posts()[0].headers["idempotency-key"]);
      expect(JSON.parse(api.posts()[1].body)).toMatchObject({ title: resultTitle, description: "Mô tả đã gõ trước khi tạo." });
      last.resolve();
    }
    await expect(drawer.getByRole("button", { name: "Lưu", exact: true })).toBeVisible();
    await expect(drawer.getByLabel("Tiêu đề")).toHaveValue(resultTitle);
    await expect(page.locator("[data-part=assignment-row]").filter({ hasText: resultTitle })).toHaveCount(1);
    expect(api.posts()).toHaveLength(outcome === "201" ? 1 : 2);
  });
}

test("P-11-330: đổi lớp không dùng dữ liệu hoặc nháp của lớp trước cho cùng khóa bài", async ({ page, context }) => {
  await asDemo(context, "teacher");
  const hold = Promise.withResolvers<void>();
  const other = draftAssignment({ title: "Bài của lớp 761988", description: "Mô tả riêng lớp 761988." });
  const api = await assignmentsApi(page, { h: { "GET assignments/:id": async (r, next) => {
    if (r.request().url().includes(`/courses/${COURSE_2}/`)) {
      await hold.promise;
      return r.fulfill(j(other));
    }
    return next(r);
  } } });
  await page.goto(PATH);
  const mine = "Nháp chỉ của lớp 761987.";
  await dialog(page).getByLabel("Mô tả").fill(mine);
  await dialog(page).getByRole("button", { name: "Đóng", exact: true }).click();
  const pick = async (code: string) => {
    await page.getByRole("button", { name: /^Chọn lớp, đang xem/ }).click();
    await page.getByRole("menuitem", { name: new RegExp(`${code} ·`) }).click();
  };
  await pick("761988");
  await page.locator(`[data-assignment-id="${A2}"]`).click();
  await expect(dialog(page).getByRole("group", { name: "Đang tải" })).toBeVisible();
  await blocked(page);
  hold.resolve();
  await expect(dialog(page).getByLabel("Tiêu đề")).toHaveValue(other.title);
  await expect(dialog(page).getByLabel("Mô tả")).toHaveValue(other.description);
  await dialog(page).getByRole("button", { name: "Đóng", exact: true }).click();
  await pick("761987");
  await page.locator(`[data-assignment-id="${A2}"]`).click();
  await expect(dialog(page).getByLabel("Mô tả")).toHaveValue(mine);
  expect(api.calls.filter(c => c.method !== "GET")).toEqual([]);
});

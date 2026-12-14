import { expect, test } from "@playwright/test";
import { COURSE, doc, docApi, json, stats } from "./support/doc-fixtures";
import { asDemo } from "./support/session";
import { mockAdminApi } from "./support/staffMock";

const routes = [
  { path: "/documents", role: "teacher", trigger: "Thao tác với Quy chế học vụ", items: ["Đổi loại", "Ngừng dùng cho Trợ lý AI", "Ẩn với sinh viên", "Lập chỉ mục lại", "Xoá"], confirm: "Xoá Quy chế học vụ?" },
  { path: "/admin/users", role: "admin", trigger: "Thao tác cho Lê Thu Hà", items: ["Khoá tài khoản"] },
  { path: "/admin/courses", role: "admin", trigger: "Hành động cho lớp 761987", items: ["Sửa", "Gán lại", "Lưu trữ lớp"], confirm: "Lưu trữ lớp 761987?" },
] as const;

for (const r of routes) {
  test(`P-11-233 ${r.path}: đủ mục khi bảng chỉ có một hàng`, async ({ page, context }, info) => {
    const width = info.project.name === "mobile" ? 375 : 1440;
    await page.setViewportSize({ width, height: 900 });
    await asDemo(context, r.role);
    if (r.path === "/documents") {
      const path = `/courses/${COURSE}/documents`;
      await docApi(page, { [`GET ${path}`]: json({ items: [doc()], next_cursor: null }), [`GET ${path}/stats`]: json(stats()) });
    } else {
      await mockAdminApi(page, 1);
    }
    await page.goto(r.path);
    const trigger = page.getByRole("button", { name: r.trigger, exact: true });
    const menu = page.getByRole("menu");
    const items = menu.getByRole("menuitem");
    await expect(page.locator("main [data-ep-overflow]:visible")).toHaveCount(1);
    await trigger.focus();
    await trigger.press("Enter");
    await expect(items).toHaveText([...r.items]);
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    for (const item of await items.all()) await item.click({ trial: true });
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    if (r.path === "/documents" && width === 1440) {
      const anchor = (await trigger.boundingBox())!;
      const height = Math.ceil(anchor.y + anchor.height + 24);
      await trigger.click();
      await page.keyboard.press("End");
      await expect(items.last()).toBeFocused();
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const pop = await menu.boundingBox();
        const button = await trigger.boundingBox();
        return !!pop && !!button && pop.y >= 0 && pop.y + pop.height < button.y;
      }).toBe(true);
      await expect(items.last()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();

      for (const focus of [items.last(), trigger]) {
        await page.setViewportSize({ width, height: 900 });
        await trigger.click();
        await focus.focus();
        await expect(focus).toBeFocused();
        await page.setViewportSize({ width, height: Math.floor(anchor.y - 8) });
        await expect(trigger).not.toBeInViewport();
        await expect(menu).toHaveCount(0);
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
        if (focus !== trigger) await expect(trigger).not.toBeFocused();
        await page.evaluate(() => {
          delete document.body.dataset.escapeConsumed;
          window.addEventListener("keydown", (e) => {
            if (e.key === "Escape") document.body.dataset.escapeConsumed = String(e.defaultPrevented);
          }, { once: true });
        });
        await page.keyboard.press("Escape");
        await expect(page.locator("body")).toHaveAttribute("data-escape-consumed", "false");
      }
      await page.setViewportSize({ width, height });

      await trigger.click();
      const pop = (await menu.boundingBox())!;
      expect(pop.y + pop.height).toBeLessThan((await trigger.boundingBox())!.y);
      await page.evaluate(() => window.scrollBy(0, 12));
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
    }
    await trigger.click();
    await page.locator("main h1").click();
    await expect(menu).toBeHidden();
    await trigger.click();
    if ("confirm" in r) {
      await items.last().click();
      await expect(page.getByRole("dialog", { name: r.confirm })).toBeVisible();
    } else {
      const patch = page.waitForRequest((req) => req.method() === "PATCH" && new URL(req.url()).pathname.endsWith("/admin/users/u1"));
      await page.keyboard.press("Enter");
      expect((await patch).postDataJSON()).toMatchObject({ status: "DISABLED" });
    }
  });
}

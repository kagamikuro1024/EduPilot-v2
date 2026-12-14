import { expect, type Page, type Route } from "@playwright/test";

type Document = { id: string; status: string; type: string; shared_from?: string; use_for_rag: boolean; visible_to_students: boolean };

export const qcDocMenu = (page: Page, id: string) => page.locator(
  `[data-doc-id="${id}"]:visible, [aria-label="Tài liệu của lớp"] [data-row-key="${id}"]:visible`,
).getByRole("button", { name: /^Thao tác với / });
const item = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });
const ai = (on: boolean) => on ? "Ngừng dùng cho Trợ lý AI" : "Dùng cho Trợ lý AI";
const students = (on: boolean) => on ? "Ẩn với sinh viên" : "Hiện cho sinh viên";

export function qcOwnedDocument(docs: Document[]) {
  const doc = docs.find((d) => !d.shared_from && d.status === "READY" && d.type !== "ANSWER_KEY");
  if (!doc) throw new Error("Fixture thiếu tài liệu READY, không phải Đáp án, của lớp gốc");
  return doc;
}

export async function qcDocMenuWrite(page: Page, courseId: string, doc: Document) {
  const menu = qcDocMenu(page, doc.id);
  const endpoint = `**/api/v1/courses/${courseId}/documents/${doc.id}`;
  const path = `/api/v1/courses/${courseId}/documents/${doc.id}`;
  const patch = (r: { request(): { method(): string }; url(): string }) => r.request().method() === "PATCH" && new URL(r.url()).pathname === path;
  const pick = async (name: string) => {
    await menu.click();
    await item(page, name).click();
  };
  const state = async (name: string) => {
    await menu.click();
    await expect(item(page, name)).toBeEnabled();
    await page.keyboard.press("Escape");
  };
  const save = async (click: () => Promise<void>, field: "use_for_rag" | "visible_to_students", value: boolean) => {
    const response = page.waitForResponse(patch);
    await click();
    const ack = await response;
    expect(ack.status()).toBe(200);
    expect(ack.request().postDataJSON()).toMatchObject({ [field]: value });
    expect(await ack.json()).toMatchObject({ [field]: value });
  };
  const blocked = (r: Route) => r.request().method() === "PATCH"
    ? r.fulfill({ status: 500, json: { code: "INTERNAL" } }) : r.fallback();
  let show = doc.visible_to_students;
  let useAI = doc.use_for_rag;
  try {
    await page.route(endpoint, blocked);
    try {
      const failed = page.waitForResponse(patch);
      await pick(ai(useAI));
      expect((await failed).status()).toBe(500);
      await expect(page.getByText("Chưa lưu được.", { exact: true })).toBeVisible();
      await state(ai(useAI));
    } finally {
      await page.unroute(endpoint, blocked);
    }
    await save(() => page.getByRole("button", { name: "Thử lại", exact: true }).click(), "use_for_rag", !useAI);
    useAI = !useAI;
    await state(ai(useAI));
    for (let i = 0; i < 5; i++) {
      await save(() => pick(students(show)), "visible_to_students", !show);
      show = !show;
    }
    await state(students(!doc.visible_to_students));
    await page.reload();
    await state(students(!doc.visible_to_students));
  } finally {
    if (show !== doc.visible_to_students) await save(() => pick(students(show)), "visible_to_students", doc.visible_to_students);
    if (useAI !== doc.use_for_rag) await save(() => pick(ai(useAI)), "use_for_rag", doc.use_for_rag);
  }
  await page.reload();
  await state(students(doc.visible_to_students));
  await state(ai(doc.use_for_rag));
}

export async function qcSharedDocumentReadOnly(page: Page, docs: Document[]) {
  const doc = docs.find((d) => d.shared_from);
  if (!doc) throw new Error("Fixture thiếu tài liệu được chia sẻ từ lớp gốc");
  await qcDocMenu(page, doc.id).click();
  for (const name of ["Đổi loại", ai(doc.use_for_rag), students(doc.visible_to_students)]) {
    await expect(item(page, name)).toBeDisabled();
    await expect(item(page, name)).toHaveAccessibleDescription("Chỉ đổi được ở lớp gốc");
  }
  await page.keyboard.press("Escape");
}

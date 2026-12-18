import { expect, test } from "@playwright/test";
import type { BrowserContext, Page, Route } from "@playwright/test";
import { asDemo } from "./support/session";
import { MID, SID, chatApi, frame, json, msg, noContent, session, sse } from "./support/chat-fixtures";

// US-P3-05: /chat THẬT (gateway giả theo hợp đồng thật, support/chat-fixtures.ts).
const open = async (page: Page, context: BrowserContext, h: Parameters<typeof chatApi>[1] = {}) => {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 }); // token dài: ca đồng hồ giả (auto ticket) chạy ở ngày khác ngày thật
  const calls = await chatApi(page, h);
  await page.goto("/chat");
  await page.locator("[data-part=chat-thread]").waitFor();
  return calls;
};
const composer = (page: Page) => page.getByRole("textbox", { name: "Câu hỏi của bạn" });
const sentStream = (...extra: string[]) =>
  sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("status", { message_id: MID, stage: "searching" }, "1:2-0"),
    frame("token", { off: 0, t: "Theo quy chế [1], " }, "1:3-0"), frame("token", { off: 18, t: "không được." }, "1:4-0"), ...extra,
    frame("done", { message_id: MID, citations: msg().citations, low_confidence: false, degraded: false }, "1:5-0"));

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "desktop", "mobile có ca 375 riêng");
});

test("Toán AI: Chat SSE và tải lại, số nguồn gốc, mã và công thức lỗi @375", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const start = String.raw`Dự báo \(T_t = b_0`;
  const end = String.raw` + b_1 t\)[7]. Với $b_0$ và \(b_1\).
\[
\frac{${"x+".repeat(40)}y}{2}
\]
Giá $5 và $10. Tính $2x+1$[7]. ` + "`$x$`\n```\n\\(y\\)\n```\n" + String.raw`\(\badcommand\) \(\href{javascript:alert(1)}{x}\)
\(a_b_c`;
  const citations = [{ ...msg().citations[0], n: 7 }, { ...msg().citations[0], n: 3, removed: true, title: "", snippet: "" }];
  let sent = false;
  await open(page, context, {
    "GET /chat/sessions": (r) => r.fulfill(json({ items: sent ? [session()] : [], next_cursor: null })),
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => {
      sent = true;
      return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"),
        frame("token", { off: 0, t: start }, "1:2-0"), frame("token", { off: start.length, t: end }, "1:3-0"),
        frame("done", { message_id: MID, citations, low_confidence: false, degraded: false }, "1:4-0")));
    },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ content: start + end, citations }), msg({ id: "u1", role: "USER", content: "Dự báo?", citations: [] })] : [], next_cursor: null })),
  });
  await composer(page).fill("Dự báo?");
  await composer(page).press("Enter");
  const thread = page.locator("[data-part=chat-thread]");
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(thread.locator("math mfrac")).toHaveCount(1);
    await expect(thread.locator("math annotation").filter({ hasText: /^2x\+1$/ })).toHaveCount(1);
    await expect(thread.locator("math annotation").first()).toHaveText("T_t = b_0 + b_1 t");
    await expect(thread.locator("code")).toHaveText(["$x$", "\\(y\\)"]);
    await expect(thread.locator("[data-part=markdown]")).toContainText("[7].");
    for (const literal of ["Giá $5 và $10.", "\\(\\badcommand\\)", "\\(a_b_c"]) await expect(thread).toContainText(literal);
    await expect(thread.locator("[data-part=markdown] a")).toHaveCount(0);
    const sources = thread.getByRole("region", { name: "Nguồn tham khảo (2)" });
    await expect(sources.getByRole("listitem")).toContainText(["[7]", "[3]"]);
    await expect(sources.getByRole("button")).toHaveCount(1);
    await expect(sources.getByText("Nguồn đã gỡ", { exact: true })).toBeVisible();
    expect(await thread.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
});

test("layout / empty: không Panel, gợi ý bấm được, không nút nhờ giảng viên", async ({ page, context }) => {
  await open(page, context);
  await expect(page.getByText("Hỏi bất cứ điều gì về lớp này")).toBeVisible();
  await expect(page.getByText("Phiên chat này chỉ bạn đọc được.", { exact: true })).toBeVisible();
  await expect(page.getByText(/Nhờ giảng viên/)).toHaveCount(0);
  await expect(page.locator("main [data-ep-panel]")).toHaveCount(0);
  await expect(composer(page)).toBeVisible();
});

// DEF-R5-19 (TC-PU06-11, US-PU-06 AC1): lớp chưa có phiên nào — cột phiên không được hiện rồi biến mất khi danh sách về chậm (CLS ≤ 0,1).
test("CLS: danh sách phiên về chậm và rỗng không làm cột chi tiết dịch (layout-shift ≤ 0,1)", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await chatApi(page, { "GET /chat/sessions": async (r) => { await new Promise((ok) => setTimeout(ok, 500)); await r.fulfill(json({ items: [], next_cursor: null })); } });
  await page.goto("/chat");
  await page.locator("[data-part=chat-thread]").waitFor();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThanOrEqual(0.1);
});

test("10.7 X1: danh sách phiên lỗi → đúng một thông báo lỗi có «Thử lại»", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  await chatApi(page, { "GET /chat/sessions": json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500) });
  await page.goto("/chat");
  await expect(page.locator("main [role=alert]")).toHaveCount(1);
  await expect(page.locator("main [role=alert]").getByRole("button", { name: "Thử lại" })).toBeVisible();
});

test("US-UX91-13 trạng thái đầu: ≤ 3 chip dưới ô soạn (1 từ Hôm nay + 2 cố định), bấm chỉ điền ô nhập, không tự gửi", async ({ page, context }) => {
  await page.route("**/api/v1/me/today**", (r) => r.fulfill(json({ no_course: false, email_verified: true, recommended: { id: "a", kind: "ASSIGNMENT_DUE", title: "Nộp Bài tập 02", reason: "Hạn ngày mai", urgency: "high", href: "/assignments", course: null }, timeline: [], continue: [] })));
  const calls = await open(page, context);
  const items = page.locator("[data-part=chat-suggestions] button");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toHaveText("Bài tập 02 hạn nộp khi nào?");
  const y = await items.first().evaluate((node) => {
    const box = node.getBoundingClientRect();
    const form = node.closest("[data-part=chat-composer]")!.querySelector("form")!.getBoundingClientRect();
    return { from: box.top - form.bottom, height: box.height };
  });
  expect(y.from).toBeGreaterThan(0);
  expect(y.height).toBeGreaterThanOrEqual(36);
  await items.nth(1).click();
  await expect(composer(page)).toHaveValue("Điểm quá trình của tôi hiện là bao nhiêu?");
  expect(calls.filter((c) => c.method === "POST")).toEqual([]);
});

for (const [kind, title, want] of [
  ["EXAM_RESULT", "Điểm bài thi Kiểm tra tuần 9 — Mật mã đã công bố", "Bài Kiểm tra tuần 9 — Mật mã tôi được mấy điểm?"],
  ["ASSIGNMENT_DUE", "Nộp Bài tập 02", "Bài tập 02 hạn nộp khi nào?"],
  ["VERIFY_EMAIL", "Xác minh email", null],
] as const) test(`gợi ý đầu theo loại việc ${kind}: chỉ gợi ý câu trợ lý trả lời được`, async ({ page, context }) => {
  await page.route("**/api/v1/me/today**", (r) => r.fulfill(json({ no_course: false, email_verified: true, recommended: { id: "a", kind, title, reason: "", urgency: "high", href: "/", course: null }, timeline: [], continue: [] })));
  await open(page, context);
  const items = page.locator("[data-part=chat-suggestions] button");
  await expect(items).toHaveCount(want ? 3 : 2);
  await expect(items.first()).toHaveText(want ?? "Điểm quá trình của tôi hiện là bao nhiêu?");
});

test("US-UX91-13 phiên mới + xoá: không nút `Phiên mới` khi phiên trống, có khi ≥ 1 tin; xoá nằm trong menu ⋯ của hàng, không thùng rác", async ({ page, context }) => {
  await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: json({ items: [msg()], next_cursor: null }),
    [`DELETE /chat/sessions/${SID}`]: noContent,
  });
  await expect(page.getByRole("button", { name: "Phiên mới" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Xoá phiên/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Quy chế thi/ }).first().click();
  await expect(page.getByRole("button", { name: "Phiên mới" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Phiên mới" })).not.toHaveAttribute("data-variant", "primary");
  await page.getByRole("button", { name: /^Thao tác với phiên/ }).click();
  await page.getByRole("menuitem", { name: "Xoá" }).click();
  await expect(page.getByText("Đã xoá phiên")).toBeVisible();
});

test("send: token chạy ra, trích nguồn mở tại chỗ, phản hồi có Hoàn tác, không placeholder", async ({ page, context }) => {
  let sent = false; // lịch sử chỉ có tin sau khi máy chủ giả nhận POST (không đếm số lần GET: React Query có thể gộp / huỷ lượt tải)
  const calls = await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => { sent = true; return r.fulfill(sentStream(frame("notice", { masked: 2 }, "1:4-1"))); },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ masked_count: 2 }), msg({ id: "u1", role: "USER", content: "Quy chế thi nói gì?", citations: [] })] : [], next_cursor: null })),
    [`PUT /chat/messages/${MID}/feedback`]: noContent,
  });
  await composer(page).fill("Quy chế thi nói gì?");
  await composer(page).press("Enter");
  await expect(page.getByText("Đã ẩn 2 thông tin cá nhân trước khi gửi cho AI")).toBeVisible();
  await expect(page.getByText(/Theo quy chế/)).toBeVisible();
  await page.getByRole("button", { name: /Nguồn tham khảo|Quy chế học vụ/ }).first().click();
  await expect(page.getByText("Sinh viên không được mang tài liệu vào phòng thi.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem tài liệu" })).toHaveAttribute("href", /\/library\/00000000-0000-7000-8000-0000000000f1/);
  await page.getByRole("button", { name: "Hữu ích", exact: true }).click();
  await expect(page.getByText("Đã ghi nhận")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hoàn tác" })).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/\[\[\s*(SV|MSSV|EMAIL|SDT|CCCD)/i);
  const post = calls.find((c) => c.method === "POST" && c.path.endsWith("/messages"))!;
  expect(post.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  expect(JSON.parse(post.body)).toEqual({ content: "Quy chế thi nói gì?" });
  await expect(composer(page)).toHaveValue("");
});

test("low confidence sentence only: một câu nhạt, không nút Nhờ giảng viên, không gọi /escalate", async ({ page, context }) => {
  let sent = false;
  const calls = await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => {
      sent = true;
      return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("token", { off: 0, t: "Theo tài liệu thì chưa rõ." }, "1:2-0"),
        frame("done", { message_id: MID, citations: [], low_confidence: true, degraded: false }, "1:3-0")));
    },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ content: "Theo tài liệu thì chưa rõ.", citations: [], low_confidence: true }), msg({ id: "u1", role: "USER", content: "Hỏi khó?", citations: [] })] : [], next_cursor: null })),
  });
  await composer(page).fill("Hỏi khó?");
  await composer(page).press("Enter");
  await expect(page.getByText("AI chưa đủ chắc chắn về câu này")).toBeVisible();
  await expect(page.getByRole("button", { name: /Nhờ giảng viên/ })).toHaveCount(0);
  await expect(page.locator("[data-part=unsure] svg")).toHaveCount(0);
  expect(calls.some((c) => /escalate/.test(c.path))).toBe(false);
  expect(await page.locator("body").innerText()).not.toMatch(/\b0[,.]\d{2,3}\b.*(tin cậy|chắc)/i); // không có con số
});

test("overloaded retry: có dòng thời gian chờ + Thử lại, không thêm bong bóng người dùng, không nút nhờ giảng viên", async ({ page, context }) => {
  let retried = false;
  await open(page, context, {
    "GET /chat/sessions": json({ items: [], next_cursor: null }),
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("error", { code: "OVERLOADED", message: "m", retry_after: 20 }, "1:2-0"))),
    [`POST /chat/messages/${MID}/retry`]: (r) => { retried = true; return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "2:1-0"), frame("token", { off: 0, t: "Xong." }, "2:2-0"), frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "2:3-0"))); },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: [retried ? msg({ content: "Xong.", citations: [] }) : msg({ content: "", stream_status: "FAILED", error_code: "OVERLOADED", citations: [] }), msg({ id: "u1", role: "USER", content: "hỏi", citations: [] })], next_cursor: null })),
  });
  await composer(page).fill("hỏi");
  await composer(page).press("Enter");
  await expect(page.getByText("AI đang bận. Thử lại sau khoảng 20 giây.")).toBeVisible();
  await expect(page.getByText(/Nhờ giảng viên/)).toHaveCount(0);
  const bubbles = await page.locator("[data-part=chat-thread]").getByText("hỏi", { exact: true }).count();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Xong.")).toBeVisible();
  expect(await page.locator("[data-part=chat-thread]").getByText("hỏi", { exact: true }).count()).toBeLessThanOrEqual(bubbles);
});

test("mask failed (DEF-R6-U5): lỗi che thông tin hiện «Chưa gửi được tin nhắn. Thử lại.»", async ({ page, context }) => {
  await open(page, context, {
    "GET /chat/sessions": json({ items: [], next_cursor: null }),
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("error", { code: "MASK_FAILED", message: "m" }, "1:2-0"))),
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: [msg({ content: "", stream_status: "FAILED", error_code: "MASK_FAILED", citations: [] }), msg({ id: "u1", role: "USER", content: "hỏi", citations: [] })], next_cursor: null })),
  });
  await composer(page).fill("hỏi");
  await composer(page).press("Enter");
  await expect(page.getByText("Chưa gửi được tin nhắn. Thử lại.")).toBeVisible();
});

test("chat unavailable (DEF-R6-U6): 503 CHAT_UNAVAILABLE hiện «Chat chưa dùng được lúc này. Thử lại sau ít phút.»", async ({ page, context }) => {
  await open(page, context, {
    "GET /chat/sessions": json({ items: [], next_cursor: null }),
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ code: "CHAT_UNAVAILABLE", message: "m", trace_id: "b".repeat(32), details: { retry_after: 30 } }, 503)),
  });
  await composer(page).fill("hỏi");
  await composer(page).press("Enter");
  await expect(page.getByText("Chat chưa dùng được lúc này. Thử lại sau ít phút.").first()).toBeVisible();
});

test("hết câu hỏi trong ngày và tin quá dài: đúng một câu kèm số của máy chủ, giữ nguyên chữ đã gõ", async ({ page, context }) => {
  const err = (code: string, status: number, limit: number) => json({ code, message: "m", trace_id: "b".repeat(32), details: { limit }, ...(status === 429 ? { retry_after: 3600 } : {}) }, status);
  let next = err("DAILY_LIMIT_REACHED", 429, 30);
  await open(page, context, { "GET /chat/sessions": json({ items: [session()], next_cursor: null }), "POST /chat/sessions": json(session(), 201), [`GET /chat/sessions/${SID}/messages`]: json({ items: [], next_cursor: null }), [`POST /chat/sessions/${SID}/messages`]: (r) => r.fulfill(next) });
  const alert = page.locator("[data-part=chat-composer]").getByRole("alert");
  await composer(page).fill("câu thứ 31");
  await composer(page).press("Enter");
  await expect(alert).toHaveText("Bạn đã dùng hết 30 câu hỏi hôm nay.");
  await expect(alert.getByRole("button")).toHaveCount(0); // gửi lại ngay cũng vô ích
  await expect(composer(page)).toHaveValue("câu thứ 31");
  next = err("MESSAGE_TOO_LONG", 422, 1000);
  await composer(page).press("Enter");
  await expect(alert).toContainText("Tin nhắn dài quá 1.000 ký tự.");
});

for (const [w, h] of [[1440, 900], [375, 812]] as const) test(`removed source @${w} (DEF-R6-D1, SRS FEAT-docs-calendar 105): mở lại phiên có trích dẫn tài liệu đã xoá → «Nguồn đã gỡ», không tên cũ, không nút mở, không «Xem tài liệu»`, async ({ page, context }) => {
  await page.setViewportSize({ width: w, height: h });
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  await chatApi(page, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: [msg({ citations: [{ n: 1, document_id: "00000000-0000-7000-8000-0000000000f1", title: "", page_no: null, snippet: "", removed: true }] }), msg({ id: "u1", role: "USER", content: "hỏi", citations: [] })], next_cursor: null })),
  });
  await page.goto(`/chat?session=${SID}`);
  await expect(page.getByText("Nguồn đã gỡ", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Nguồn đã gỡ/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Xem tài liệu" })).toHaveCount(0);
});

test("DEF-GP10-03: đang ở /chat, mở thông báo «GV đã trả lời» (điều hướng cùng route tới ?session=…) → hiện đúng phiên, không cần tải lại", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  await chatApi(page, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: [msg({ content: "Câu trả lời đã có sẵn" })], next_cursor: null, openTickets: 0 })),
  });
  await page.goto("/chat");
  await page.locator("[data-part=chat-thread]").waitFor();
  await expect(page.getByText("Hỏi bất cứ điều gì về lớp này")).toBeVisible();
  await page.evaluate((sid) => window.history.pushState(null, "", `/chat?session=${sid}`), SID);
  await expect(page.getByText("Câu trả lời đã có sẵn")).toBeVisible();
  await expect(page.getByText("Hỏi bất cứ điều gì về lớp này")).toHaveCount(0);
});

test("exam lock: ô soạn khoá kèm giờ mở lại, không nêu tên bài thi, nháp không mất", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2" });
  const until = new Date(Date.now() + 40 * 60_000).toISOString();
  await context.route("**/api/v1/me/exam-lock", (r) => r.fulfill(json({ locked: true, until })));
  await chatApi(page);
  await page.goto("/chat");
  await expect(page.getByText(/Chat tạm khóa trong lúc bạn làm bài thi\. Dùng lại được sau \d{2}:\d{2}\./)).toBeVisible();
  await expect(composer(page)).toBeDisabled();
  expect(await page.locator("main").innerText()).not.toMatch(/Kiểm tra tuần|INT1006|bài thi tuần/i);
});

test("409 EXAM_IN_PROGRESS khi gửi: giữ chữ trong ô soạn", async ({ page, context }) => {
  await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: json({ code: "EXAM_IN_PROGRESS", message: "m", trace_id: "b".repeat(32), details: { until: new Date(Date.now() + 600_000).toISOString() } }, 409),
  });
  await composer(page).fill("chữ không được mất");
  await composer(page).press("Enter");
  await expect(page.locator("[data-part=chat-composer]").getByRole("alert")).toContainText("Chat tạm khóa trong lúc bạn làm bài thi");
  await expect(composer(page)).toHaveValue("chữ không được mất");
});

test("draft: nháp tự lưu 2 s và khôi phục sau tải lại", async ({ page, context }) => {
  await open(page, context);
  await composer(page).fill("nháp của tôi");
  await page.waitForTimeout(2500);
  await page.reload();
  await page.locator("[data-part=chat-thread]").waitFor();
  await expect(composer(page)).toHaveValue("nháp của tôi");
});

test("draft theo phiên: đang xem một phiên, gõ nháp, tải lại → vẫn đúng phiên đó và nháp còn (UX13-19)", async ({ page, context }) => {
  const h = {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: json({ items: [msg()], next_cursor: null }),
  };
  await open(page, context, h);
  await page.getByRole("button", { name: /Quy chế thi/ }).first().click();
  await composer(page).fill("nháp sau khi gửi");
  await page.waitForTimeout(2500);
  await page.reload();
  await page.locator("[data-part=chat-thread]").waitFor();
  expect(new URL(page.url()).searchParams.get("session")).toBe(SID);
  await expect(composer(page)).toHaveValue("nháp sau khi gửi");
});

test("reload mid-stream: tin đang sinh được nối lại bằng Last-Event-ID, câu trả lời đủ", async ({ page, context }) => {
  let gets = 0;
  const calls = await open(page, context, {
    [`GET /chat/sessions`]: json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) => {
      gets++;
      const asst = gets === 1 ? msg({ content: "Theo quy chế", stream_status: "STREAMING", streaming: true, citations: [] }) : msg({ content: "Theo quy chế đầy đủ.", citations: [] });
      return r.fulfill(json({ items: [asst, msg({ id: "u1", role: "USER", content: "hỏi", citations: [] })], next_cursor: null }));
    },
    [`GET /chat/messages/${MID}/stream`]: (r) => r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("token", { off: 0, t: "Theo quy chế" }, "1:2-0"), frame("token", { off: 12, t: " đầy đủ." }, "1:3-0"), frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "1:4-0"))),
  });
  await page.locator("[data-part=chat-history] button[aria-pressed]").click();
  await expect(page.getByText("Theo quy chế đầy đủ.")).toBeVisible();
  expect(calls.some((c) => c.path === `/chat/messages/${MID}/stream`)).toBe(true);
});

test("đang chảy: dấu trích dẫn thô [1, 2] không lộ cho sinh viên (QC dot-r «chữ thô»)", async ({ page, context }) => {
  await open(page, context, {
    [`GET /chat/sessions`]: json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: [msg({ content: "DoS là tấn công làm cạn tài nguyên [1, 2] và [3", stream_status: "STREAMING", streaming: true, citations: [] }), msg({ id: "u1", role: "USER", content: "hỏi", citations: [] })], next_cursor: null })),
    [`GET /chat/messages/${MID}/stream`]: (r) => r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("token", { off: 0, t: "DoS là tấn công làm cạn tài nguyên [1, 2] và [3" }, "1:2-0"))),
  });
  await page.locator("[data-part=chat-history] button[aria-pressed]").click();
  await expect(page.getByText(/DoS là tấn công làm cạn tài nguyên/)).toBeVisible();
  expect(await page.locator("[data-part=chat-thread]").innerText()).not.toMatch(/\[\d/);
});

test("calendar tool block: lịch hiện thành danh sách dòng, không JSON thô", async ({ page, context }) => {
  const ev = [{ title: "Thi giữa kỳ", type: "EXAM", starts: "Chủ Nhật, 20/12 · 14:00", location: "P.301" }, { title: "Nộp báo cáo", type: "OTHER", starts: "Thứ Ba, 22/12 · 09:00" }];
  let sent = false;
  await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => { sent = true; return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("block", { kind: "exam_schedule", data: { events: ev } }, "1:2-0"), frame("token", { off: 0, t: "Lịch thi của bạn:" }, "1:3-0"), frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "1:4-0"))); },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ citations: [], content: "Lịch thi của bạn:", blocks: [{ kind: "exam_schedule", data: { events: ev } }] }), msg({ id: "u1", role: "USER", content: "Khi nào thi?", citations: [] })] : [], next_cursor: null })),
  });
  await composer(page).fill("Khi nào thi?");
  await composer(page).press("Enter");
  const block = page.locator("[data-part=calendar-block]").first();
  await expect(block).toBeVisible();
  await expect(block.getByRole("heading", { name: "Lịch thi" })).toBeVisible();
  await expect(block.getByRole("listitem")).toHaveCount(2);
  await expect(block).toContainText("Chủ Nhật, 20/12 · 14:00 Thi giữa kỳ · P.301");
  expect(await block.innerText()).not.toMatch(/[{}\[\]"]|events/);
});

test("my grade question: câu hỏi điểm của mình → câu trả lời có số, khối dữ liệu điểm không hiện thô, không nút nhờ giảng viên", async ({ page, context }) => {
  const facts = { status: "IN_PROGRESS", qt: "8.25", components: [{ key: "midterm", name: "Giữa kỳ", weight: "20", status: "PUBLISHED", score: "8.25" }], scheme: { scheme_no: 1 } };
  const answer = "Điểm quá trình hiện tại của bạn là 8,25 trên 10.";
  let sent = false;
  const calls = await open(page, context, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => {
      sent = true;
      return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), frame("block", { kind: "grade_summary", data: facts }, "1:2-0"), frame("token", { off: 0, t: answer }, "1:3-0"),
        frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "1:4-0")));
    },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ citations: [], content: answer, blocks: [{ kind: "grade_summary", data: facts }] }), msg({ id: "u1", role: "USER", content: "Điểm giữa kỳ của em?", citations: [] })] : [], next_cursor: null })),
  });
  await composer(page).fill("Điểm giữa kỳ của em?");
  await composer(page).press("Enter");
  await expect(page.getByText(answer)).toBeVisible();
  const body = await page.locator("[data-part=chat-thread]").innerText();
  expect(body).not.toMatch(/[{}\[\]"]|qt_milli|scheme_no|grade_summary/);
  await expect(page.getByRole("button", { name: /Nhờ giảng viên/ })).toHaveCount(0);
  const post = calls.find((c) => c.method === "POST" && c.path.endsWith("/messages"))!;
  expect(JSON.parse(post.body)).toEqual({ content: "Điểm giữa kỳ của em?" }); // danh tính không đi theo thân yêu cầu
});

// US-P4-01: nút "Nhờ giảng viên hỗ trợ" (AC7, AC8, AC9) — máy chủ giả theo hợp đồng: `can_escalate`, `ticket`, `open_tickets`.
const ESC = `/chat/messages/${MID}/escalate`;
const ticket = (status = "OPEN", created_at = new Date().toISOString()) => ({ id: "00000000-0000-7000-8000-0000000000a1", status, created_at });
async function openAsked(page: Page, context: BrowserContext, opts: { onEscalate?: (r: Route) => Promise<void> | void; asst?: Record<string, unknown>; open?: number } = {}) {
  let asked = false;
  const fulfillAsked = (r: Route) => { asked = true; return r.fulfill(json({ ticket: ticket(), already: false }, 201)); };
  const onEscalate = opts.onEscalate ?? fulfillAsked;
  const calls = await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: (r) =>
      r.fulfill(json({ items: [msg({ citations: [], can_escalate: true, ticket: asked ? ticket() : null, ...opts.asst }), msg({ id: "u1", role: "USER", content: "Hỏi ngoài tài liệu", citations: [] })], next_cursor: null, open_tickets: opts.open ?? 0 })),
    [`POST ${ESC}`]: (r) => onEscalate(r),
  });
  await page.locator("[data-part=chat-history] button[aria-pressed]").click();
  await page.locator("[data-part=ask-staff], [data-part=ticket-status]").first().waitFor();
  return calls;
}
const askBtn = (page: Page) => page.getByRole("button", { name: "Nhờ giảng viên hỗ trợ" });

test("escalate button: có ở câu thường, một tooltip duy nhất, bấm đổi thành dòng trạng thái", async ({ page, context }) => {
  const calls = await openAsked(page, context);
  await expect(askBtn(page)).toHaveCount(1);
  await expect(askBtn(page)).toHaveAttribute("title", "Giảng viên sẽ đọc câu hỏi này và câu trả lời của AI");
  await askBtn(page).click();
  await expect(page.getByText("Đang chờ giảng viên · vừa gửi")).toBeVisible();
  await expect(askBtn(page)).toHaveCount(0);
  expect(calls.filter((c) => c.path === ESC)).toHaveLength(1);
});

test("escalate button: câu mẫu (can_escalate = false) không có nút", async ({ page, context }) => {
  await open(page, context, {
    "GET /chat/sessions": json({ items: [session()], next_cursor: null }),
    [`GET /chat/sessions/${SID}/messages`]: json({ items: [msg({ citations: [], can_escalate: false }), msg({ id: "u1", role: "USER", content: "câu mẫu", citations: [] })], next_cursor: null, open_tickets: 0 }),
  });
  await page.locator("[data-part=chat-history] button[aria-pressed]").click();
  await expect(page.getByText(/Theo quy chế/)).toBeVisible();
  await expect(page.getByText(/Nhờ giảng viên/)).toHaveCount(0);
});

test("escalate double click: bấm đúp chỉ phát một request", async ({ page, context }) => {
  const calls = await openAsked(page, context);
  await askBtn(page).dblclick();
  await expect(page.getByText("Đang chờ giảng viên · vừa gửi")).toBeVisible();
  expect(calls.filter((c) => c.path === ESC)).toHaveLength(1);
});

test("escalate error: 500 hoàn lại nút kèm Thử lại, bấm lại thành công", async ({ page, context }) => {
  let n = 0;
  await openAsked(page, context, {
    onEscalate: (r: Route) => (++n === 1 ? r.fulfill(json({ code: "INTERNAL", message: "m", trace_id: "b".repeat(32) }, 500)) : r.fulfill(json({ ticket: ticket(), already: false }, 201))),
  });
  await askBtn(page).click();
  await expect(page.getByText("Chưa gửi được. Thử lại")).toBeVisible();
  await expect(askBtn(page)).toBeVisible();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Đang chờ giảng viên · vừa gửi")).toBeVisible();
});

test("escalate offline: giữ Đang gửi… rồi gửi lại khi có mạng, đúng một ticket", async ({ page, context }) => {
  const calls = await openAsked(page, context);
  await context.setOffline(true);
  await askBtn(page).click();
  await expect(page.getByText("Đang gửi…")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Đang chờ giảng viên · vừa gửi")).toBeVisible();
  expect(calls.filter((c) => c.path === ESC)).toHaveLength(1);
});

test("escalate cap: đã có 5 ticket mở thì nút khoá, tooltip nêu lý do", async ({ page, context }) => {
  await openAsked(page, context, { open: 5 });
  await expect(askBtn(page)).toBeDisabled();
  await expect(askBtn(page)).toHaveAttribute("title", "Bạn đang có 5 câu hỏi chờ giảng viên");
});

test("auto ticket: dưới ngưỡng đã tự mở → câu nhạt + dòng trạng thái, không nút, không số", async ({ page, context }) => {
  // đồng hồ cố định giữa ngày: "3 giờ trước" tính theo NGÀY LỊCH giờ VN nên đổi thành "hôm qua 21:18" khi chạy trong 3 giờ đầu sau nửa đêm (CI 00:03 giờ VN từng đỏ) — #19
  const noon = new Date("2026-10-29T10:00:00+07:00");
  await page.clock.install({ time: noon });
  await openAsked(page, context, { asst: { low_confidence: true, ticket: ticket("OPEN", new Date(noon.getTime() - 3 * 3600_000).toISOString()) } });
  await expect(page.getByText("AI chưa đủ chắc chắn về câu này")).toBeVisible();
  await expect(page.getByText(/Đang chờ giảng viên · đã gửi 3 giờ trước/)).toBeVisible();
  await expect(askBtn(page)).toHaveCount(0);
  expect(await page.locator("main").innerText()).not.toMatch(/confidence|độ tin cậy/i);
});

test("claimed: 'đã chờ N phút' tự tăng mỗi phút khi để trang mở (QC US-P4-05 TC-28)", async ({ page, context }) => {
  const noon = new Date("2026-10-29T10:00:00+07:00");
  await page.clock.install({ time: noon });
  await openAsked(page, context, { asst: { ticket: ticket("CLAIMED", new Date(noon.getTime() - 13 * 60_000).toISOString()) } });
  await expect(page.getByText("Giảng viên đã nhận · đã chờ 13 phút")).toBeVisible();
  await page.clock.fastForward(2 * 60_000);
  await expect(page.getByText("Giảng viên đã nhận · đã chờ 15 phút")).toBeVisible();
});

test("375: không tràn ngang, vùng chạm ≥ 44 px", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, context);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const small = await page.locator("main button:visible").evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height < 44 && !b.closest("[data-part=chat-thread]")).map((b) => b.textContent));
  expect(small).toEqual([]);
});

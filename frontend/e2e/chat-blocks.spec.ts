import { expect, test } from "@playwright/test";
import { asDemo } from "./support/session";
import { MID, SID, chatApi, frame, json, msg, session, sse } from "./support/chat-fixtures";

// DEF-GP10-01: khối dữ liệu tool (chuyên cần, phát biểu, tài liệu) KHÔNG lộ khoá tiếng Anh / JSON thô cho sinh viên (DESIGN §13). Chạy cả desktop và mobile 375.
const ATTENDANCE = { recorded: 9, present: 6, late: 1, excused: 0, absent: 2, recent_absent: [{ session_no: 7, date: "2026-11-12" }, { session_no: 5, date: "2026-11-05" }] };
const PARTICIPATION = { speak_count: 2, points_total: "0.50", recent: [{ date: "2026-11-12", type: "SPEAK", points: "0.25" }] };
const LIBRARY = { results: [{ doc_id: "d1", title: "Quy chế", snippet: "…" }] };
const blocks = [{ kind: "attendance", data: ATTENDANCE }, { kind: "participation", data: PARTICIPATION }, { kind: "library_results", data: LIBRARY }];

test("khối chuyên cần / phát biểu: nhãn tiếng Việt, không khoá kỹ thuật, không JSON; khối tài liệu không dựng bảng thô", async ({ page, context }) => {
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  let sent = false;
  await chatApi(page, {
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => {
      sent = true;
      return r.fulfill(sse(frame("status", { message_id: MID, stage: "received" }, "1:1-0"), ...blocks.map((b, i) => frame("block", b, `1:${i + 2}-0`)), frame("token", { off: 0, t: "Đây là dữ liệu của bạn." }, "1:9-0"),
        frame("done", { message_id: MID, citations: [], low_confidence: false, degraded: false }, "1:10-0")));
    },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: sent ? [msg({ citations: [], content: "Đây là dữ liệu của bạn.", blocks }), msg({ id: "u1", role: "USER", content: "Em vắng mấy buổi?", citations: [] })] : [], next_cursor: null })),
  });
  await page.goto("/chat");
  await page.locator("[data-part=chat-thread]").waitFor();
  await page.getByRole("textbox", { name: "Câu hỏi của bạn" }).fill("Em vắng mấy buổi?");
  await page.getByRole("textbox", { name: "Câu hỏi của bạn" }).press("Enter");
  const att = page.getByRole("region", { name: "Chuyên cần" });
  await expect(att).toBeVisible();
  await expect(att).toContainText("Vắng2");
  await expect(att).toContainText("Có mặt6");
  await expect(att).toContainText("Buổi vắng gần đây12/11, 05/11");
  await expect(page.getByRole("region", { name: "Phát biểu" })).toContainText("Điểm cộng0,50");
  const body = await page.locator("[data-part=chat-thread]").innerText();
  expect(body).not.toMatch(/[{}\[\]"]|absent|present|late|excused|recorded|recent|speak_count|points_total|Kết quả/);
  await expect(page.getByRole("region", { name: "Kết quả" })).toHaveCount(0);
});

test("S13-7: đọc hết trả lời dài và khối lịch ở 375/200%; hỏi tiếp giữ đúng nguồn cả sau reload", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "ca tự đặt khung nhìn");
  await page.setViewportSize({ width: 375, height: 812 });
  await asDemo(context, "student", { person: "sv-2", expIn: 366 * 86400 });
  const clock = "Thứ Sáu, 20/11 · 14:00";
  const event = { kind: "upcoming_events", data: { events: [{ title: "Buổi ôn tập", starts: clock, location: "P.302" }] } };
  const tail = "Hạn cuối là 23:59 thứ Sáu.";
  const long = `${"Bài tập được nộp trong mục Bài tập. ".repeat(14)}${tail}`;
  const followID = "00000000-0000-7000-8000-0000000000e2";
  const follow = "Theo quy chế [1], sinh viên không được mang tài liệu.";
  const direct = msg({ content: long, blocks: [event], citations: [] });
  const sourced = msg({ id: followID, content: follow });
  const history: ReturnType<typeof msg>[] = [];
  const sent: string[] = [];
  await chatApi(page, {
    "GET /chat/sessions": (r) => r.fulfill(json({ items: history.length ? [session()] : [], next_cursor: null })),
    "POST /chat/sessions": json(session(), 201),
    [`POST /chat/sessions/${SID}/messages`]: (r) => {
      const question = r.request().postDataJSON().content as string;
      const first = sent.length === 0;
      const answer = first ? direct : sourced;
      sent.push(question);
      history.unshift(answer, msg({ id: `u${sent.length}`, role: "USER", content: question, citations: [] }));
      return r.fulfill(sse(frame("status", { message_id: answer.id, stage: "received" }, "1:1-0"),
        frame("token", { off: 0, t: answer.content }, "1:2-0"),
        ...(first ? [frame("block", event, "1:3-0")] : []),
        frame("done", { message_id: answer.id, citations: answer.citations, low_confidence: false, degraded: false, route_label: "LIBRARY_SEARCH" }, "1:4-0")));
    },
    [`GET /chat/sessions/${SID}/messages`]: (r) => r.fulfill(json({ items: history, next_cursor: null })),
  });
  await page.goto("/chat");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const input = page.getByRole("textbox", { name: "Câu hỏi của bạn" });
  await input.fill("Bài tập 02 hạn nộp khi nào?");
  await input.press("Enter");
  const thread = page.locator("[data-part=chat-thread]");
  const answer = thread.getByText(long, { exact: true });
  await expect(answer).toBeVisible();
  const lastWords = async () => answer.evaluate((node, text) => {
    const leaf = node.lastChild!;
    const range = document.createRange();
    range.setStart(leaf, (leaf.textContent?.length ?? 0) - text.length);
    range.setEndAfter(leaf);
    const bottom = range.getBoundingClientRect().bottom;
    return bottom > 0 && bottom <= document.querySelector("[data-part=chat-composer]")!.getBoundingClientRect().top;
  }, tail);
  await expect.poll(lastWords).toBe(true);
  await expect(thread.getByRole("region", { name: "Lịch sắp tới" })).toContainText("P.302");
  await expect(thread.getByRole("button", { name: /Nguồn tham khảo|Quy chế học vụ/ })).toHaveCount(0);

  await page.reload();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(answer).toBeVisible();
  await expect(thread.getByRole("region", { name: "Lịch sắp tới" })).toContainText(clock);
  await input.fill("Thế quy chế cho mang tài liệu vào phòng thi không?");
  await input.press("Enter");
  const source = thread.getByRole("button", { name: /Nguồn tham khảo|Quy chế học vụ/ }).first();
  await source.click();
  await expect(thread.getByRole("link", { name: "Xem tài liệu" })).toHaveAttribute("href", /\/library\/00000000-0000-7000-8000-0000000000f1/);
  await page.reload();
  await source.click();
  await expect(thread.getByRole("link", { name: "Xem tài liệu" })).toHaveAttribute("href", /\/library\/00000000-0000-7000-8000-0000000000f1/);
  await expect(thread.getByRole("region", { name: "Lịch sắp tới" })).toHaveCount(1);
  await expect(thread).not.toContainText(/LIBRARY_SEARCH|route_label|cosine|upcoming_events/);
  expect(sent).toEqual(["Bài tập 02 hạn nộp khi nào?", "Thế quy chế cho mang tài liệu vào phòng thi không?"]);
});

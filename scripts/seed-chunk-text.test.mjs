// node --test scripts/seed-chunk-text.test.mjs — bài mẫu của seed không còn chú thích HTML của docling.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanThreadBody, cleanThreadTitle, stripDoclingComments, threadCandidate } from "./seed-chunk-text.mjs";

test("bỏ <!-- formula-not-decoded --> và chú thích nhiều dòng, giữ chữ và danh sách", () => {
  assert.equal(stripDoclingComments("Tiêu đề\n- a\n<!-- formula-not-decoded -->\n- b <!-- image --> c\n<!-- nhiều\ndòng -->\nhết"), "Tiêu đề\n- a\n- b  c\nhết");
});
test("không chú thích thì giữ nguyên; chỉ có chú thích thì rỗng", () => {
  assert.equal(stripDoclingComments("a\n\nb"), "a\n\nb");
  assert.equal(stripDoclingComments("<!-- formula-not-decoded -->"), "");
});

test("tiêu đề: bỏ ký tự đầu dòng của PDF; thân: gạch đầu dòng lạ thành «- »", () => {
  assert.equal(cleanThreadTitle("· Phreaker"), "Phreaker");
  assert.equal(cleanThreadTitle("– - Tiêu đề thường"), "Tiêu đề thường");
  assert.equal(cleanThreadTitle("Không đầu dòng"), "Không đầu dòng");
  assert.equal(cleanThreadTitle("■ Example: phishing"), "Example: phishing");
  assert.equal(cleanThreadTitle("▪ ● ○ Tiêu đề"), "Tiêu đề");
  assert.equal(cleanThreadBody("Mở đầu\n– ý một\n· ý hai\n  • ý ba\n■ ý bốn\n- đã chuẩn\nA – B giữa dòng"), "Mở đầu\n- ý một\n- ý hai\n  - ý ba\n- ý bốn\n- đã chuẩn\nA – B giữa dòng");
});

test("threadCandidate: chỉ nhận đoạn trùng nguyên văn chuỗi đã nhúng sau khi làm sạch", () => {
  const text = "Một đoạn nội dung đủ dài để làm thân bài mẫu của thread.\n- ý một";
  assert.deepEqual(threadCandidate({ heading: "Access Attacks", text }), { title: "Access Attacks", body: text });
  assert.deepEqual(threadCandidate({ heading: null, text: `Dòng đầu làm tiêu đề\n${text}` }), { title: "Dòng đầu làm tiêu đề", body: text });
  assert.equal(threadCandidate({ heading: "· Phreaker", text }), null); // tiêu đề bị làm sạch
  assert.equal(threadCandidate({ heading: "Linear Trend", text: `${text}\n<!-- formula-not-decoded -->` }), null); // thân bị làm sạch
  assert.equal(threadCandidate({ heading: "Linear Trend", text: `${text}\n– ý hai` }), null);
  assert.equal(threadCandidate({ heading: "12.", text: `Dòng đầu làm tiêu đề\n${text}` }), null); // tiêu đề không chữ: chuỗi nhúng có "12." mà bài thì không
});
test("threadCandidate: loại đoạn quá ngắn, quá dài hoặc có chuỗi 8 chữ số", () => {
  assert.equal(threadCandidate({ heading: "Tiêu đề đủ dài", text: "ngắn" }), null);
  assert.equal(threadCandidate({ heading: "Tiêu đề đủ dài", text: "a".repeat(3001) }), null);
  assert.equal(threadCandidate({ heading: "Tiêu đề đủ dài", text: `${"a".repeat(50)} 20220001` }), null);
});

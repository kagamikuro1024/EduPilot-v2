// Đoạn tài liệu do docling sinh có chú thích HTML (`<!-- formula-not-decoded -->`, `<!-- image -->`…): không đưa vào bài mẫu của seed.
// Bỏ chú thích (kể cả nhiều dòng); dòng chỉ có chú thích bỏ cả dòng; gộp dòng trống liền nhau.
export function stripDoclingComments(text) {
  return text
    .replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*(\n|$)/gm, "") // dòng chỉ có chú thích: bỏ cả dòng
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Tiêu đề thread từ một đoạn tài liệu: bỏ ký tự đầu dòng dán từ PDF («· Phreaker», «– Tiêu đề», «■ Example»). */
export const cleanThreadTitle = (title) => title.replace(/^\s*(?:[-–—·•*■▪●○◦▶►]+\s*)+/, "").trim();

/** Thân thread từ một đoạn tài liệu: gạch đầu dòng lạ của PDF («– », «· », «• ») thành «- » để hiển thị là danh sách Markdown. */
export const cleanThreadBody = (body) => body.replace(/^([ \t]*)[–—·•■▪●○◦▶►]\s+/gm, "$1- ");

/**
 * Bài mẫu từ một đoạn tài liệu `{heading, text}`, hoặc null nếu đoạn không dùng được. Chỉ nhận đoạn mà làm sạch xong VẪN trùng nguyên văn chuỗi đã nhúng
 * (`heading + "\n" + text`, ingest.EmbedInput): vectơ giả là băm của cả chuỗi, lệch một ký tự thì cosine ≈ 0,06 < RAG_SIM_FLOOR và AI bỏ qua thread.
 */
export function threadCandidate({ heading, text }) {
  const embedded = heading ? `${heading}\n${text}` : text;
  const h = heading ? stripDoclingComments(heading) : "", t = stripDoclingComments(text);
  const [first, ...rest] = t.split("\n");
  const [rawTitle, rawBody] = h && /\p{L}{3}/u.test(h) ? [h, t] : [first, rest.join("\n")];
  const title = cleanThreadTitle(rawTitle), body = cleanThreadBody(rawBody);
  if (title.length < 8 || title.length > 180 || body.length < 40 || body.length > 3000 || /\d{8}/.test(`${title}${body}`)) return null;
  return `${title}\n${body}` === embedded ? { title, body } : null;
}

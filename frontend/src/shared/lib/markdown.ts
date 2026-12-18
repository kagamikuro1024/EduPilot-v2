/**
 * Bộ phân tích Markdown TỐI THIỂU (SRS FEAT-weekly-exam 4.1.2, Q21): đoạn, tiêu đề (`#`…`######`), nhấn (`**đậm**`, `*nghiêng*`), mã (`inline` và khối ```), danh sách, bảng.
 * Chỉ sinh cây dữ liệu — bộ vẽ (`shared/domain/Markdown.tsx`) dựng React node. HTML thô KHÔNG có cú pháp riêng: `<script>`, `<img onerror=…>` chỉ là chữ.
 * Không ảnh, không liên kết (kể cả tự nhận URL). An toàn nằm ở việc không bao giờ đưa chuỗi vào `dangerouslySetInnerHTML`, không ở việc cắt chuỗi lúc lưu.
 */
export type Inline = { t: "text" | "math" | "code"; v: string } | { t: "strong"; c: Inline[] } | { t: "em"; c: Inline[] };
export type Block =
  | { t: "p"; c: Inline[] }
  | { t: "h"; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "code"; v: string }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] };

// Chỉ câu AI: đọc mã trước, rồi công thức nguyên khối, trước khi xét * và _.
// $ đơn phải sát nội dung hai đầu, không đóng trước chữ số (Giá $5 và $10).
const delimiters = new Map([["\\(", "\\)"], ["\\[", "\\]"], ["$$", "$$"], ["$", "$"]]);

/** `_` giữa chữ / số (snake_case, a_1) là một phần của từ, không mở / đóng nghiêng. */
const WORD = /[\p{L}\p{N}]/u;

export function parseInline(s: string, math = false): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ t: "code", v: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (math && (ch === "\\" || ch === "$")) {
      const open = ch === "$" && s[i + 1] !== "$" ? "$" : s.slice(i, i + 2);
      const close = delimiters.get(open);
      if (close && s[i - 1] !== "\\" && !(open === "$" && /\s/.test(s[i + 1]))) {
        const start = i + open.length;
        const end = s.indexOf(close, start);
        const raw = s.slice(i, end < 0 ? undefined : end + close.length);
        if (!raw.includes("`") && (open !== "$" || !raw.includes("\n"))) {
          if (end < 0) {
            // Giá đơn không có dấu đóng: vẫn đọc công thức tiếp theo.
            if (open === "$" && /\d/.test(s[start])) {
              buf += ch;
              i++;
              continue;
            }
            buf += raw;
            break;
          }
          if (open !== "$" || !(/\s/.test(s[end - 1]) || /\d/.test(s[end + 1]))) {
            flush();
            out.push({ t: s.slice(start, end).trim() ? "math" : "text", v: raw });
            i += raw.length;
            continue;
          }
        }
      }
    }
    if (ch === "*" && s[i + 1] === "*") {
      const end = s.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: "strong", c: parseInline(s.slice(i + 2, end), math) });
        i = end + 2;
        continue;
      }
    }
    if (ch === "*" || (ch === "_" && !WORD.test(s[i - 1] ?? ""))) {
      let end = s.indexOf(ch, i + 1);
      while (ch === "_" && end > 0 && WORD.test(s[end + 1] ?? "")) end = s.indexOf(ch, end + 1); // `_` giữa từ không đóng nhấn
      if (end > i + 1 && s[i + 1] !== " " && s[end - 1] !== " ") {
        flush();
        out.push({ t: "em", c: parseInline(s.slice(i + 1, end), math) });
        i = end + 1;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

const HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_UL = /^\s*[-*]\s+(.*)$/;
const LIST_OL = /^\s*\d+[.)]\s+(.*)$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
const isSep = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/**
 * Bỏ chú thích HTML `<!-- … -->` (kể cả nhiều dòng) NGOÀI khối mã: đó là ghi chú nội bộ của người soạn tệp, không phải nội dung để đọc (BUG-S9-02).
 * Chú thích chưa đóng bỏ tới hết văn bản. Trong khối ``` thì giữ nguyên chữ; các HTML thô khác vẫn chỉ là chữ.
 */
export function stripComments(src: string): string {
  const out: string[] = [];
  let fence = false;
  let open = false;
  for (const line of src.split("\n")) {
    if (!open && line.trimStart().startsWith("```")) fence = !fence;
    if (fence || (!open && line.trimStart().startsWith("```"))) {
      out.push(line);
      continue;
    }
    let rest = line;
    let kept = "";
    for (;;) {
      if (open) {
        const end = rest.indexOf("-->");
        if (end < 0) break;
        rest = rest.slice(end + 3);
        open = false;
      }
      const start = rest.indexOf("<!--");
      if (start < 0) {
        kept += rest;
        break;
      }
      kept += rest.slice(0, start);
      rest = rest.slice(start + 4);
      open = true;
    }
    out.push(kept);
  }
  return out.join("\n");
}

// Gom khối toán trước khi phân loại dòng: "- b" là phép trừ, không phải mục danh sách.
function joinDisplayLines(lines: string[]): string[] {
  const out: string[] = [];
  let fence = false;
  let close: string | undefined;
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith("```")) {
      if (close) out.push(lines.slice(start, i).join("\n"));
      close = undefined;
      fence = !fence;
    } else if (!fence) {
      for (const [token] of line.matchAll(/`[^`]*`|\\\\|\\\[|\\\]|\$\$/g)) {
        if (close) {
          if (token === close) close = undefined;
        } else if (token === "\\[" || token === "$$") {
          close = delimiters.get(token);
        }
      }
    }
    if (!close) {
      out.push(start === i || fence ? line : lines.slice(start, i + 1).join("\n"));
      start = i + 1;
    }
  }
  if (close) out.push(lines.slice(start).join("\n"));
  return out;
}

export function parseMarkdown(src: string, math = false): Block[] {
  const inline = (value: string) => parseInline(value, math);
  const raw = stripComments(src.replace(/\r\n?/g, "\n")).split("\n");
  const lines = math ? joinDisplayLines(raw) : raw;
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }
    if (line.trimStart().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) body.push(lines[i++]);
      i++; // dòng đóng (có hoặc không)
      blocks.push({ t: "code", v: body.join("\n") });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line).map(inline);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") rows.push(cells(lines[i++]).map(inline));
      blocks.push({ t: "table", head, rows });
      continue;
    }
    const head = HEAD.exec(line);
    if (head) {
      blocks.push({ t: "h", level: head[1].length as 1 | 2 | 3 | 4 | 5 | 6, c: inline(head[2]) });
      i++;
      continue;
    }
    const ul = LIST_UL.exec(line);
    const ol = LIST_OL.exec(line);
    if (ul || ol) {
      const re = ul ? LIST_UL : LIST_OL;
      const items: Inline[][] = [];
      while (i < lines.length) {
        const m = re.exec(lines[i]);
        if (!m) break;
        items.push(inline(m[1]));
        i++;
      }
      blocks.push({ t: ul ? "ul" : "ol", items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !lines[i].trimStart().startsWith("```") && !LIST_UL.test(lines[i]) && !LIST_OL.test(lines[i]) && !HEAD.test(lines[i])) para.push(lines[i++]);
    blocks.push({ t: "p", c: inline(para.join("\n")) });
  }
  return blocks;
}

/**
 * Bộ phân tích Markdown TỐI THIỂU (SRS FEAT-weekly-exam 4.1.2, Q21): đoạn, tiêu đề (`#`…`######`), nhấn (`**đậm**`, `*nghiêng*`), mã (`inline` và khối ```), danh sách, bảng,
 * công thức (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`: giữ nguyên chữ TeX, không dựng ký hiệu — chưa có thư viện vẽ công thức; bên trong không có nhấn nên `a_1`, `x^*` không bị đổi).
 * Chỉ sinh cây dữ liệu — bộ vẽ (`shared/domain/Markdown.tsx`) dựng React node. HTML thô KHÔNG có cú pháp riêng: `<script>`, `<img onerror=…>` chỉ là chữ.
 * Không ảnh, không liên kết (kể cả tự nhận URL). An toàn nằm ở việc không bao giờ đưa chuỗi vào `dangerouslySetInnerHTML`, không ở việc cắt chuỗi lúc lưu.
 */
export type Inline = { t: "text"; v: string } | { t: "strong"; c: Inline[] } | { t: "em"; c: Inline[] } | { t: "code"; v: string } | { t: "math"; v: string; display: boolean };

/** Chữ cái / chữ số (kể cả tiếng Việt có dấu): `_` nằm giữa hai ký tự này là một phần của từ (`snake_case`, `a_1`), không mở / đóng nhấn. */
const WORD = /[\p{L}\p{N}]/u;

/** Công thức bắt đầu tại i: trả [nội dung, vị trí sau dấu đóng, dạng khối] hoặc null. `$…$` cần chữ sát hai dấu và không theo sau bằng số («từ $5 đến $10» vẫn là chữ). */
function mathAt(s: string, i: number): [string, number, boolean] | null {
  const pair = (open: string, close: string, display: boolean): [string, number, boolean] | null => {
    if (!s.startsWith(open, i)) return null;
    const end = s.indexOf(close, i + open.length);
    if (end <= i + open.length) return null;
    const v = s.slice(i + open.length, end);
    return [display ? v.trim() : v, end + close.length, display];
  };
  const fenced = pair("$$", "$$", true) ?? pair("\\[", "\\]", true) ?? pair("\\(", "\\)", false);
  if (fenced) return fenced;
  if (s[i] !== "$" || s[i + 1] === "$" || s[i + 1] === undefined || /\s/.test(s[i + 1])) return null;
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\n" && s[j + 1] === "\n") return null;
    if (s[j] === "$" && s[j - 1] !== "\\") {
      if (/\s/.test(s[j - 1]) || /\d/.test(s[j + 1] ?? "")) return null;
      return [s.slice(i + 1, j), j + 1, false];
    }
  }
  return null;
}
export type Block =
  | { t: "p"; c: Inline[] }
  | { t: "h"; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "code"; v: string }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] };

export function parseInline(s: string): Inline[] {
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
    if (ch === "$" || (ch === "\\" && (s[i + 1] === "(" || s[i + 1] === "["))) {
      const m = mathAt(s, i);
      if (m) {
        flush();
        out.push({ t: "math", v: m[0], display: m[2] });
        i = m[1];
        continue;
      }
    }
    if (ch === "*" && s[i + 1] === "*") {
      const end = s.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: "strong", c: parseInline(s.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (ch === "*" || (ch === "_" && !WORD.test(s[i - 1] ?? ""))) {
      let end = s.indexOf(ch, i + 1);
      while (ch === "_" && end > 0 && WORD.test(s[end + 1] ?? "")) end = s.indexOf(ch, end + 1); // `_` giữa từ không đóng nhấn
      if (end > i + 1 && s[i + 1] !== " " && s[end - 1] !== " ") {
        flush();
        out.push({ t: "em", c: parseInline(s.slice(i + 1, end)) });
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

export function parseMarkdown(src: string): Block[] {
  const lines = stripComments(src.replace(/\r\n?/g, "\n")).split("\n");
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
      const head = cells(line).map(parseInline);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") rows.push(cells(lines[i++]).map(parseInline));
      blocks.push({ t: "table", head, rows });
      continue;
    }
    const head = HEAD.exec(line);
    if (head) {
      blocks.push({ t: "h", level: head[1].length as 1 | 2 | 3 | 4 | 5 | 6, c: parseInline(head[2]) });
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
        items.push(parseInline(m[1]));
        i++;
      }
      blocks.push({ t: ul ? "ul" : "ol", items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !lines[i].trimStart().startsWith("```") && !LIST_UL.test(lines[i]) && !LIST_OL.test(lines[i]) && !HEAD.test(lines[i])) para.push(lines[i++]);
    blocks.push({ t: "p", c: parseInline(para.join("\n")) });
  }
  return blocks;
}

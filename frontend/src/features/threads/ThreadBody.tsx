import { Markdown } from "@/shared/domain";
import { bodyToMarkdown, type ReadMention } from "./threadsText";

/**
 * Nội dung một bài. Chữ người dùng đi từ máy chủ ở dạng đã thoát cùng `mentions` (SRS §5.7, §6.4): dựng một dấu `\`, chữ `@{n}` gõ tay và tag thật (đậm, màu mực, không liên kết).
 * Câu AI và bản Staff sửa câu AI là chữ thường (`plain`): không bỏ thoát.
 */
export function ThreadBody({ body, mentions, plain }: { body: string; mentions?: readonly ReadMention[]; plain?: boolean }) {
  return <Markdown math={plain} source={plain ? body : bodyToMarkdown(body, mentions ?? [])} />;
}

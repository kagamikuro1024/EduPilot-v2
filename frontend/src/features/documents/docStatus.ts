import type { DocRow, DocStatus } from "./documentsApi";

/** Nhãn trung tính khi việc bị hoãn do trần AI hằng ngày (SRS-DOT-0 §3.7); `deferred` chỉ có ở API của Staff. */
export const DEFERRED_LABEL = "Dời sang mai";

const STATUS_LABEL: Record<DocStatus, string> = { QUEUED: "Đang xử lý", PROCESSING: "Đang xử lý", READY: "Sẵn sàng", FAILED: "Lỗi" };

type Doc = Pick<DocRow, "status" | "deferred">;

const isDeferred = (d: Doc) => d.deferred === true && (d.status === "QUEUED" || d.status === "PROCESSING");

export const docStatusText = (d: Doc): string => (isDeferred(d) ? DEFERRED_LABEL : STATUS_LABEL[d.status]);

export const docStatusTone = (d: Doc): "red" | "amber" | "neutral" => (d.status === "FAILED" ? "red" : isDeferred(d) ? "neutral" : "amber");

/** Còn việc đang chạy thật: hàng bị hoãn chờ đến mai nên không cần lấy lại mỗi 5 giây. */
export const docBusy = (d: Doc): boolean => (d.status === "QUEUED" || d.status === "PROCESSING") && !isDeferred(d);

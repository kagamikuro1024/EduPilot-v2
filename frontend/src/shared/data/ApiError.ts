import { userMessageFor } from "@/shared/i18n/vi";

export type ServerErrorCode =
  | "BAD_REQUEST" | "UNAUTHENTICATED" | "TOKEN_EXPIRED" | "TOKEN_INVALID" | "FORBIDDEN" | "NOT_FOUND" | "METHOD_NOT_ALLOWED"
  | "CONFLICT" | "VERSION_CONFLICT" | "IDEMPOTENCY_IN_PROGRESS" | "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA_TYPE" | "VALIDATION_FAILED"
  | "INVALID_CURSOR" | "IDEMPOTENCY_KEY_REUSED" | "IDEMPOTENCY_KEY_REQUIRED" | "RATE_LIMITED" | "DAILY_LIMIT_REACHED" | "AI_DAILY_LIMIT" | "SSE_LIMIT_REACHED" | "INTERNAL"
  | "SERVICE_UNAVAILABLE" | "NOT_READY" | "DEADLINE_EXCEEDED"
  | "OVERLOADED" | "LLM_NOT_CONFIGURED" | "LLM_UNAVAILABLE" | "PROVIDER_IN_USE" | "MODEL_DIMS_MISMATCH" | "ROUTE_INVALID" | "DECISION_REAL_DISABLED"
  // 10.6 — lưu ý chấm (backend-go/internal/httpapi/apierr/guidance.go)
  | "GUIDANCE_DISABLED" | "ITEM_NOT_DRAFT" | "ITEM_NOT_RESETTABLE" | "NOTHING_TO_APPLY" | "GUIDANCE_TEXT_REJECTED" | "MIXED_GUIDANCE"
  | "INVALID_CREDENTIALS" | "LOGIN_THROTTLED" | "ACCOUNT_DISABLED" | "SESSION_REVOKED" | "LINK_INVALID" | "EMAIL_NOT_VERIFIED"
  | "JOIN_CODE_INVALID" | "COURSE_FULL" | "COURSE_ARCHIVED"
  // 10.8 — điểm danh tự phục vụ: mã QR / mã ngắn sai hoặc quá hạn (422). KHÔNG thuộc AUTH_CODES: không refresh, không đăng xuất (P-108-11)
  | "CHECKIN_TOKEN_INVALID" | "CHECKIN_TOKEN_EXPIRED" | "SELF_CHECKIN_DISABLED" | "WINDOW_ALREADY_OPEN" | "WINDOW_CLOSED" | "WINDOW_OPEN" | "NO_WINDOW" | "ROUND_LIMIT" | "CHECKIN_UNRESOLVED"
  | "DEVICE_CHALLENGE_INVALID" | "ATTESTATION_FAILED" | "ATTESTATION_UNAVAILABLE"
  | "EXAM_IN_PROGRESS" | "CHAT_BUSY" | "MESSAGE_TOO_LONG" | "CHAT_UNAVAILABLE" | "MESSAGE_NOT_RETRYABLE" | "ANSWER_KEY_NOT_VISIBLE" | "FILE_GONE" | "DOCUMENT_SHARED_READONLY" | "DOCUMENT_DUPLICATE" | "DOCUMENT_DUPLICATE_ELSEWHERE" | "FILE_TYPE_NOT_ALLOWED" | "FILE_TOO_LARGE" | "FILE_TYPE_MISMATCH" | "UPLOAD_INCOMPLETE" | "UPLOAD_NOT_FOUND" | "PII_DETECTED" | "POST_STATE_CONFLICT"
  | "TICKET_ALREADY_CLAIMED" | "TICKET_STATE_INVALID" | "TICKET_LIMIT_REACHED" | "TICKET_REOPEN_EXPIRED" | "MESSAGE_NOT_ESCALATABLE" | "MESSAGE_NOT_RATEABLE" | "PII_IN_ANSWER" | "KNOWLEDGE_PERSONAL"
  | "ALREADY_REPORTED" | "CANNOT_REPORT_OWN" | "EDIT_LOCKED_VERIFIED" | "PIN_LIMIT" | "CRISIS_SUPPORT" | "POST_CHECK_UNAVAILABLE" | "COURSE_HAS_STUDENTS"
  | "SESSION_DUPLICATE" | "SESSION_HAS_ATTENDANCE" | "NOT_ENOUGH_DATA" | "OUTREACH_LIMIT" | "STUDENT_NOT_ACTIVE"
  | "SCHEME_NOT_CONFIRMED" | "SCHEME_HAS_UNCLEAR" | "SCHEME_NOT_DRAFT" | "NO_DRAFT" | "DRAFT_EXISTS" | "GRADEBOOK_LOCKED" | "ITEM_NOT_EDITABLE" | "ITEM_NOT_PUBLISHABLE" | "SCORE_OUT_OF_RANGE" | "SCORE_PRECISION" | "GRADES_INCOMPLETE" | "NOT_LOCKED" | "NOT_ENOUGH_GRADES" | "FINAL_ALREADY_LOCKED"
  // P7 — bài tập, nộp bài, chấm, phúc khảo, tích hợp (backend-go/internal/httpapi/apierr/assignments.go)
  | "TYPE_NOT_SUPPORTED" | "RUBRIC_INVALID" | "RUBRIC_LOCKED" | "RUBRIC_REQUIRED" | "REFERENCE_ANSWER_REQUIRED" | "RUBRIC_SUGGEST_INVALID" | "HAS_SUBMISSIONS" | "LINKED_TO_GRADEBOOK"
  | "ASSIGNMENT_NOT_FOUND" | "CHANNEL_NOT_ALLOWED" | "SUBMISSION_CLOSED" | "ALREADY_REVIEWED" | "SUBMISSION_LOCKED" | "LATE_RULE_LOCKED" | "LATE_RECOMPUTED" | "FILE_EMPTY"
  | "FILE_CONTENT_MISMATCH" | "SUPERSEDED" | "SCORE_STEP" | "SCORES_REQUIRED" | "RESULT_PUBLISHED" | "NOT_REVIEWED" | "ALREADY_PUBLISHED" | "ASSIGNMENT_SCALE_MISMATCH"
  | "ASSIGNMENT_ALREADY_LINKED" | "APPEAL_ALREADY_FILED" | "APPEAL_ALREADY_DECIDED" | "APPEAL_DISABLED" | "APPEAL_WINDOW_CLOSED" | "CRITERION_UNKNOWN" | "REASON_LENGTH" | "RESPONSE_REQUIRED" | "NO_CHANGE"
  | "TEAMS_AUTH_FAILED" | "TEAMS_CONSENT_REQUIRED" | "TEAMS_RESPONSE_INVALID" | "FILE_DOWNLOAD_FAILED"
  | "ASSIGNMENT_NOT_PUBLISHED" | "ENTRY_UNSAFE" | "ENTRY_TYPE_NOT_ALLOWED" | "ZIP_LIMIT"
  // P9 — luyện đề, thi thử, trích / sinh câu hỏi (backend-go/internal/httpapi/apierr/practice.go)
  | "NOT_ENOUGH_QUESTIONS" | "TAB_TAKEN_OVER" | "ANSWER_LOCKED" | "INVALID_OPTION_ID" | "INVALID_QUESTION" | "NOT_ANSWERED" | "NOT_SUBMITTED" | "WRONG_DOCUMENT_TYPE" | "CITATION_REQUIRED" | "PREVIEW_REQUIRED" | "TOO_LONG" | "TYPE_NOT_SUPPORTED_IN_EXAM" | "ATTEMPT_CLOSED" | "DOCUMENT_NOT_READY";
  // P10 — quan sát AI (backend-go/internal/httpapi/apierr/observability.go)
export type ServerErrorCodeP10 = "REASON_REQUIRED" | "PAYLOAD_EXPIRED";
export type ApiErrorCode = ServerErrorCodeP10 | ServerErrorCode | "BAD_GATEWAY" | "NETWORK" | "ABORTED" | "PARSE_ERROR" | "BAD_TARGET";

export const AUTH_CODES: readonly string[] = ["TOKEN_EXPIRED", "TOKEN_INVALID", "UNAUTHENTICATED"];

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  userMessage: string;
  traceId?: string;
  details?: unknown;
  retryAfter?: number; // giây
  conflict?: { currentVersion: number; current: unknown };

  constructor(init: { status: number; code: string; message?: string; traceId?: string; details?: unknown; retryAfter?: number }) {
    super(init.message || init.code);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code as ApiErrorCode;
    this.traceId = init.traceId;
    this.details = init.details;
    this.retryAfter = init.retryAfter;
    this.userMessage = userMessageFor(init.code, init.retryAfter, (init.details as { limit?: unknown } | undefined)?.limit);
    if (init.code === "VERSION_CONFLICT" && init.details && typeof init.details === "object") {
      const d = init.details as { current_version?: number; current?: unknown };
      if (typeof d.current_version === "number") this.conflict = { currentVersion: d.current_version, current: d.current };
    }
  }
}

/** 422 VALIDATION_FAILED: `details[]` = [{field, code, message}] → { field: message }. Trường lặp giữ lỗi đầu tiên. */
export function fieldErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return out;
  for (const d of err.details as Array<{ field?: string; message?: string; code?: string }>) {
    if (d && typeof d.field === "string" && !(d.field in out)) out[d.field] = d.message || d.code || "Giá trị chưa hợp lệ.";
  }
  return out;
}

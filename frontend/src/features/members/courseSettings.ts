import type { JoinInfo } from "./classApi";

export type JoinPatch = Pick<JoinInfo, "enabled" | "require_approval" | "expires_at" | "capacity" | "allowed_email_domain">;
export type Geofence = { lat: number; lng: number; radius_m: number };
export type Policy = { self_checkin: boolean; rotate_seconds: number; late_after_min: number; require: "WEB" | "APP"; geofence?: Geofence | null; campus_cidrs?: string[] };
export type Risk = { attendance_ok_min: string; activity_min_per_week: number; study_min_minutes: number; signals_required: number; absent_alert: number };
export type CourseDetail = {
  settings?: { version: number; escalation_threshold?: string; risk?: Risk };
  attendance?: Policy;
  allow_study_time_opt_out?: boolean;
  counts?: { students_active: number; students_pending: number };
};
export type CoursePatch = { escalation_threshold?: string; risk?: Partial<Risk>; attendance?: Policy; allow_study_time_opt_out?: boolean };

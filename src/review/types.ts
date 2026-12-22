export const REVIEW_ROLES = ["correctness", "security", "tests"] as const;
export type ReviewRole = typeof REVIEW_ROLES[number];
export type Severity = "critical" | "high" | "medium" | "low";
export interface ReviewFile { path: string; content: string; deleted?: boolean }
export interface CheckResult { name: string; status: "passed" | "failed" | "not-run" | "cancelled"; exitCode?: number; output?: string; snapshotId?: string; at?: string }
export interface ReviewSnapshot { id: string; head: string; files: ReviewFile[]; diff: string; checks: CheckResult[]; capturedAt: string }
export interface Finding { severity: Severity; file: string; line: number; title: string; explanation: string }
export interface ReviewerResult { role: ReviewRole; model: string; status: "completed" | "failed" | "cancelled"; findings: Finding[]; error?: string }
export interface ReviewTask { role: ReviewRole; focus: string }
export interface ReviewReport { snapshot: ReviewSnapshot; results: ReviewerResult[]; summary?: string; sourceStatus?: "unchanged" | "changed" | "unavailable"; sourceCheckedAt?: string }

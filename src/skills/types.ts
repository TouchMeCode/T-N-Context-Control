import type { NormalizedMessage, Source } from "../core/types";

export type SkillTarget = "universal" | "codex" | "claude" | "gemini";

export interface SkillDraftRequest {
  name: string;
  description: string;
  messages: NormalizedMessage[];
  source: Source;
  originLabel?: string;
}

export interface SkillValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface SkillTargetOption {
  target: SkillTarget;
  label: string;
  detail: string;
}


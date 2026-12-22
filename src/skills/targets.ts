import * as path from "path";
import type { SkillTarget, SkillTargetOption } from "./types";

const TARGET_DIRS: Record<SkillTarget, string> = {
  universal: path.join(".agents", "skills"),
  codex: path.join(".agents", "skills"),
  claude: path.join(".claude", "skills"),
  gemini: path.join(".gemini", "skills"),
};

export const SKILL_TARGETS: SkillTargetOption[] = [
  {
    target: "universal",
    label: "Universal Agent Skill (Recommended)",
    detail: ".agents/skills — portable across compatible AI tools",
  },
  {
    target: "codex",
    label: "Codex",
    detail: ".agents/skills — Codex project skills",
  },
  {
    target: "claude",
    label: "Claude Code",
    detail: ".claude/skills",
  },
  {
    target: "gemini",
    label: "Gemini CLI",
    detail: ".gemini/skills",
  },
];

export function skillRelativePath(target: SkillTarget, name: string): string {
  if (!Object.prototype.hasOwnProperty.call(TARGET_DIRS, target)) {
    throw new Error("Unknown Skill target.");
  }
  return path.join(TARGET_DIRS[target], name, "SKILL.md");
}


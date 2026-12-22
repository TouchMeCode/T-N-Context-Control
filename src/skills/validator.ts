import type { SkillValidationIssue } from "./types";
import { slugifySkillName } from "./generator";
import { parseDocument } from "yaml";

const SECRET_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: "OpenAI-style API key", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { label: "GitHub token", pattern: /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/ },
  { label: "AWS access key", pattern: /\bAKIA[A-Z0-9]{16}\b/ },
  { label: "private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  {
    label: "inline credential",
    pattern: /\b(?:api[_-]?key|password|secret|token)["']?\s*[:=]\s*["']?[A-Za-z0-9_./+\-=]{12,}/i,
  },
];

const DANGEROUS_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: "recursive forced deletion", pattern: /\brm\s+-rf\b|Remove-Item[^\n]*(?:-Recurse[^\n]*-Force|-Force[^\n]*-Recurse)/i },
  { label: "destructive Git reset", pattern: /\bgit\s+reset\s+--hard\b/i },
  { label: "forced Git push", pattern: /\bgit\s+push\b[^\n]*(?:\s--force(?:-with-lease)?\b|\s-f\b)/i },
  { label: "download piped to shell", pattern: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sh|bash|zsh)\b/i },
  { label: "PowerShell expression execution", pattern: /\bInvoke-Expression\b|\biex\s*\(/i },
  { label: "Windows recursive deletion", pattern: /\b(?:del|rmdir)\s+\/(?:s|q)\b/i },
];

const MACHINE_PATH_PATTERNS: RegExp[] = [
  /\b[A-Za-z]:\\Users\\[^\\\s]+\\/i,
  /\/(?:Users|home)\/[^/\s]+\//,
];

/** Shared screening for exported Skills and code explicitly selected for review. */
export function credentialLabels(content: string): string[] {
  return SECRET_PATTERNS.filter((secret) => secret.pattern.test(content)).map((secret) => secret.label);
}

export function validateSkill(content: string, expectedName?: string): SkillValidationIssue[] {
  const issues: SkillValidationIssue[] = [];
  // Check the entire draft, including invalid metadata, for credentials.
  for (const secret of SECRET_PATTERNS) {
    if (secret.pattern.test(content)) {
      issues.push({
        severity: "error",
        code: "security.secret",
        message: `Possible ${secret.label} detected. Remove credentials before saving.`,
      });
    }
  }
  const frontmatter = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontmatter) {
    issues.push({
      severity: "error",
      code: "frontmatter.missing",
      message: "SKILL.md must begin with YAML front matter enclosed by --- lines.",
    });
    return issues;
  }

  let metadata: Record<string, unknown>;
  try {
    const document = parseDocument(frontmatter[1], { uniqueKeys: true });
    if (document.errors.length > 0 || document.warnings.length > 0) {
      throw new Error("Invalid YAML");
    }
    const value: unknown = document.toJS({ maxAliasCount: 0 });
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Metadata must be a mapping");
    }
    metadata = value as Record<string, unknown>;
  } catch {
    issues.push({
      severity: "error",
      code: "frontmatter.invalid",
      message: "Fix the YAML front matter: use unique keys, valid quotes, and no aliases.",
    });
    return issues;
  }
  const name = typeof metadata.name === "string" ? metadata.name : undefined;
  const description = typeof metadata.description === "string" ? metadata.description.trim() : undefined;
  if (!name) {
    issues.push({ severity: "error", code: "name.missing", message: "Skill name is required." });
  } else {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
      issues.push({
        severity: "error",
        code: "name.invalid",
        message: "Skill name must be kebab-case using a-z, 0-9, and hyphens (maximum 64 characters).",
      });
    }
    if (expectedName && name !== slugifySkillName(expectedName)) {
      issues.push({
        severity: "error",
        code: "name.mismatch",
        message: `Front matter name must match the target folder (${slugifySkillName(expectedName)}).`,
      });
    }
    // These are non-portable Windows device names or reserved Claude names.
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|synced|anthropic-skills)$/i.test(name)) {
      issues.push({ severity: "error", code: "name.reserved", message: "Choose a non-reserved, portable Skill name." });
    }
  }

  if (!description) {
    issues.push({
      severity: "error",
      code: "description.missing",
      message: "A specific description is required so the AI knows when to activate the skill.",
    });
  } else if (description.length > 500) {
    issues.push({
      severity: "warning",
      code: "description.long",
      message: "The description is longer than 500 characters and may trigger unreliably.",
    });
  }

  const body = content.slice(frontmatter[0].length).trim();
  if (metadata.hooks !== undefined || /!`[^`]*`/.test(content)) {
    issues.push({ severity: "warning", code: "security.host-execution", message: "This Skill contains hooks or dynamic shell expansion that a compatible AI host may execute when loading it. Inspect these instructions before installing." });
  }
  if (body.length < 80) {
    issues.push({
      severity: "error",
      code: "body.short",
      message: "Skill instructions are too short to define a repeatable workflow.",
    });
  }

  for (const danger of DANGEROUS_PATTERNS) {
    if (danger.pattern.test(content)) {
      issues.push({
        severity: "warning",
        code: "security.dangerous-command",
        message: `Potentially dangerous instruction detected: ${danger.label}.`,
      });
    }
  }
  if (MACHINE_PATH_PATTERNS.some((pattern) => pattern.test(content))) {
    issues.push({
      severity: "warning",
      code: "privacy.machine-path",
      message: "A machine-specific user path was detected. Prefer a workspace-relative path.",
    });
  }
  return issues;
}


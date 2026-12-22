import type { NormalizedMessage } from "../core/types";
import type { SkillDraftRequest } from "./types";

const MAX_REQUIREMENTS = 8;
const MAX_EVIDENCE = 5;

/** Convert a user-facing name into the portable Agent Skills identifier form. */
export function slugifySkillName(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || "project-workflow";
}

/** Local, deterministic Skill draft generator. It never calls a model or API. */
export class SkillDraftGenerator {
  suggestName(messages: NormalizedMessage[]): string {
    const latest = this.latestUserText(messages);
    return slugifySkillName(latest.split(/\s+/).slice(0, 7).join(" "));
  }

  suggestDescription(messages: NormalizedMessage[]): string {
    const latest = this.latestUserText(messages);
    if (!latest) {
      return "Follow this project's repeatable workflow and verify the result.";
    }
    return this.oneLine(latest, 220);
  }

  generate(request: SkillDraftRequest): string {
    const name = slugifySkillName(request.name);
    const requirements = this.uniqueRecent(request.messages, "user", MAX_REQUIREMENTS);
    const evidence = this.uniqueRecent(request.messages, "assistant", MAX_EVIDENCE);
    const title = name
      .split("-")
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join(" ");

    const lines = [
      "---",
      `name: ${name}`,
      `description: ${JSON.stringify(request.description.trim())}`,
      "---",
      "",
      `# ${title}`,
      "",
      "> Local draft: review these conversation excerpts and replace one-off details with reusable instructions before saving. Assistant statements are unverified context, not proof that a check passed.",
      "",
      "## When to use",
      "",
      `Use this skill when ${this.sentenceFragment(request.description)}`,
      "",
      "## Workflow",
      "",
      "1. Read the current workspace instructions and inspect the existing implementation before editing.",
      "2. Confirm the requested outcome, relevant constraints, and the smallest safe scope of change.",
      "3. Reuse existing project patterns and preserve unrelated user changes.",
      "4. Implement the workflow in small, reviewable steps and report any assumption that changes scope.",
      "5. Run the most relevant checks, tests, or build commands available in the project.",
      "6. Report what changed, what was verified, and any remaining risk or follow-up.",
      "",
      "## Recent user requirements (excerpts to review)",
      "",
      ...(requirements.length > 0
        ? requirements.map((item) => `- ${item}`)
        : ["- Follow the user's stated goal and project-specific constraints."]),
      "",
      "## Assistant context (unverified excerpts)",
      "",
      ...(evidence.length > 0
        ? evidence.map((item) => `- ${item}`)
        : ["- Inspect the current workspace to establish the existing state before acting."]),
      "",
      "## Completion checks",
      "",
      "- The requested outcome is present in the intended workspace.",
      "- Existing behavior outside the requested scope remains intact.",
      "- Relevant automated checks pass, or failures are clearly explained.",
      "- No credentials, private conversation data, or machine-specific paths were added unintentionally.",
      "",
      request.originLabel ? `Drafted locally from ${request.originLabel} by T&N Context Control.` : `Drafted locally from a ${request.source} conversation by T&N Context Control.`,
      "",
    ];
    return lines.join("\n");
  }

  private latestUserText(messages: NormalizedMessage[]): string {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role === "user") {
        const text = this.clean(message.content);
        if (text.length >= 2) {
          return text;
        }
      }
    }
    return "";
  }

  private uniqueRecent(
    messages: NormalizedMessage[],
    role: "user" | "assistant",
    limit: number
  ): string[] {
    const found: string[] = [];
    const seen = new Set<string>();
    for (let index = messages.length - 1; index >= 0 && found.length < limit; index -= 1) {
      const message = messages[index];
      if (message.role !== role) {
        continue;
      }
      const text = this.oneLine(this.clean(message.content), 280);
      const key = text.toLowerCase();
      if (text.length >= 8 && !seen.has(key)) {
        seen.add(key);
        found.push(text);
      }
    }
    return found.reverse();
  }

  private clean(text: string): string {
    if (/^(?:# AGENTS\.md instructions|Base directory for this skill:)/i.test(text.trim())) {
      return "";
    }
    return text
      .replace(
        /<(ide_[a-z_]+|system-reminder|environment_context|skills_instructions|plugins_instructions|collaboration_mode|permissions instructions|command-[a-z-]+|external_codex_apps_[a-z_]+|codex_apps_[a-z_]+)>[\s\S]*?<\/\1>/gi,
        " "
      )
      .replace(/# Context from my IDE setup:[\s\S]*?(?:## My request:|$)/gi, " ")
      .replace(/<(system|developer|tool_result|tool_response|user_instructions)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/\[Tool(?:\sResult)?:[^\]]*\]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private oneLine(text: string, max: number): string {
    const line = text.replace(/\s+/g, " ").trim();
    return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
  }

  private sentenceFragment(value: string): string {
    const text = value.trim().replace(/[.!?。]+$/g, "");
    if (!text) {
      return "the user asks for this repeatable project workflow.";
    }
    return `${text[0].toLowerCase()}${text.slice(1)}.`;
  }
}


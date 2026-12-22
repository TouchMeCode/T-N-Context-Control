import * as path from "path";
import * as vscode from "vscode";
import type { NormalizedMessage, Source } from "../core/types";
import { logError } from "../core/log";
import { SkillExporter } from "./exporter";
import { SkillDraftGenerator, slugifySkillName } from "./generator";
import { SKILL_TARGETS } from "./targets";
import type { SkillTarget } from "./types";
import { validateSkill } from "./validator";

export interface SkillWorkspaceSelection {
  cancelled: boolean;
  root?: string;
}

export interface SkillConversation {
  messages: NormalizedMessage[];
  source: Source;
  originLabel?: string;
  suggestedName?: string;
  suggestedDescription?: string;
}

interface SkillTargetQuickPickItem extends vscode.QuickPickItem {
  target: SkillTarget;
}

/** VS Code wizard around the pure Skill generator, validator, and exporter. */
export class SkillWizard {
  private static active: SkillWizard | undefined;
  static saveActiveDraft(): void { SkillWizard.active?.saveDraft(); }
  private readonly generator = new SkillDraftGenerator();
  private readonly exporter = new SkillExporter();
  private preview: vscode.TextDocument | undefined;
  private requestSave: (() => void) | undefined;
  private dismissDraft: (() => void) | undefined;
  private readonly draftSubscriptions: vscode.Disposable[] = [];

  saveDraft(): void {
    if (vscode.window.activeTextEditor?.document === this.preview) this.requestSave?.();
  }

  private updateDraftContext(): void {
    const active = this.preview !== undefined && !this.preview.isClosed &&
      vscode.window.activeTextEditor?.document === this.preview;
    void vscode.commands?.executeCommand("setContext", "contextControl.skillDraftActive", active);
  }

  constructor(
    private readonly selectWorkspace: () => Promise<SkillWorkspaceSelection>,
    private readonly findConversation: (workspaceRoot: string) => Promise<SkillConversation | undefined>
  ) {}

  async run(): Promise<void> {
    if (SkillWizard.active) {
      void vscode.window.showInformationMessage("Context Control: finish or cancel the open Skill draft first.");
      return;
    }
    SkillWizard.active = this;
    try {
      await this.runSteps();
    } catch (err) {
      logError("create Skill failed", err);
      void vscode.window.showErrorMessage(
        "Context Control: could not create or save the Skill. Your open draft is preserved. Run 'Context Control: Show Logs' for details."
      );
    } finally {
      if (SkillWizard.active === this) SkillWizard.active = undefined;
      this.requestSave = undefined;
      this.dismissDraft = undefined;
      this.preview = undefined;
      this.draftSubscriptions.forEach((subscription) => subscription.dispose());
      this.draftSubscriptions.length = 0;
      this.updateDraftContext();
    }
  }

  private async runSteps(): Promise<void> {
    const resolved = await this.selectWorkspace();
    if (resolved.cancelled) {
      return;
    }
    const workspaceRoot = resolved.root;
    if (!workspaceRoot) {
      void vscode.window.showWarningMessage(
        "Context Control: open a project folder before creating a workspace Skill."
      );
      return;
    }

    const conversation = await this.findConversation(workspaceRoot);
    if (!conversation) {
      void vscode.window.showWarningMessage(
        `Context Control: no conversation found for ${path.basename(workspaceRoot)}.`
      );
      return;
    }

    const name = await this.askName(conversation);
    if (!name) {
      return;
    }
    const description = await this.askDescription(conversation);
    if (!description) {
      return;
    }
    const target = await this.askTarget();
    if (!target) {
      return;
    }

    const draft = this.generator.generate({
      name,
      description,
      messages: conversation.messages,
      source: conversation.source,
      originLabel: conversation.originLabel,
    });
    const preview = await vscode.workspace.openTextDocument({ content: draft, language: "markdown" });
    this.preview = preview;
    const editorChanges = vscode.window.onDidChangeActiveTextEditor?.(() => this.updateDraftContext());
    if (editorChanges) {
      this.draftSubscriptions.push(editorChanges);
    }
    const closedDocuments = vscode.workspace.onDidCloseTextDocument?.((document) => {
      if (document === preview) {
        this.dismissDraft?.();
      }
    });
    if (closedDocuments) {
      this.draftSubscriptions.push(closedDocuments);
    }
    await vscode.window.showTextDocument(preview, { preview: false });
    this.updateDraftContext();
    let finalContent: string;
    while (true) {
      const action = await new Promise<string | undefined>((resolve) => {
        this.requestSave = () => resolve("Save Skill");
        this.dismissDraft = () => resolve(undefined);
        // The editor action remains available if the notification is hidden.
        void vscode.window.showInformationMessage(
          `Context Control: edit this local ${conversation.originLabel ?? conversation.source} draft for ${path.basename(workspaceRoot)}, then use Save Skill here or in the editor toolbar.`,
          "Save Skill",
          "Cancel"
        ).then(resolve, () => resolve(undefined));
      });
      this.requestSave = undefined;
      this.dismissDraft = undefined;
      if (action !== "Save Skill" || preview.isClosed) {
        return;
      }
      finalContent = preview.getText();
      const validation = await this.approveValidation(finalContent, name);
      if (validation === "cancelled") {
        return;
      }
      if (validation === "approved") {
        break;
      }
      await vscode.window.showTextDocument(preview, { preview: false });
    }

    let overwrite = false;
    if (this.exporter.exists(workspaceRoot, target, name)) {
      const destination = this.exporter.destination(workspaceRoot, target, name);
      const openDocument = vscode.workspace.textDocuments?.find(
        (document) => document.uri.scheme === "file" && path.relative(document.uri.fsPath, destination) === ""
      );
      if (openDocument?.isDirty) {
        void vscode.window.showWarningMessage(
          "Context Control: this Skill has unsaved changes in the editor. Save or revert those changes before replacing it. Your draft is still open."
        );
        return;
      }
      const overwriteChoice = await vscode.window.showWarningMessage(
        `A Skill already exists at ${destination}. Replace its SKILL.md?`,
        { modal: true },
        "Replace"
      );
      if (overwriteChoice !== "Replace") {
        return;
      }
      overwrite = true;
    }

    const saved = this.exporter.write(
      workspaceRoot,
      target,
      name,
      finalContent,
      overwrite
    );
    const savedDocument = await vscode.workspace.openTextDocument(saved);
    await vscode.window.showTextDocument(savedDocument, { preview: false });
    void vscode.window.showInformationMessage(`Context Control: Skill saved to ${saved}. Start a new agent session in this project to load it.`);
  }

  private async askName(conversation: SkillConversation): Promise<string | undefined> {
    const value = await vscode.window.showInputBox({
      title: "Create Skill from Conversation — 1/3",
      prompt: "Choose a portable kebab-case Skill name",
      value: conversation.suggestedName ?? this.generator.suggestName(conversation.messages),
      placeHolder: "release-readiness-review",
      ignoreFocusOut: true,
      validateInput: (input) => {
        const trimmed = input.trim();
        if (!trimmed) {
          return "Skill name is required.";
        }
        if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|synced|anthropic-skills)$/i.test(trimmed)) {
          return "Choose a non-reserved, portable Skill name.";
        }
        return trimmed === slugifySkillName(trimmed)
          ? undefined
          : "Use lowercase letters, numbers, and single hyphens only (maximum 64 characters).";
      },
    });
    return value ? slugifySkillName(value) : undefined;
  }

  private async askDescription(
    conversation: SkillConversation
  ): Promise<string | undefined> {
    const value = await vscode.window.showInputBox({
      title: "Create Skill from Conversation — 2/3",
      prompt: "Describe exactly when an AI should activate this Skill",
      value: conversation.suggestedDescription ?? this.generator.suggestDescription(conversation.messages),
      placeHolder: "Review a release for correctness, privacy, and missing verification.",
      ignoreFocusOut: true,
      validateInput: (input) => {
        const length = input.trim().length;
        if (length < 20) {
          return "Use at least 20 characters so the Skill can trigger reliably.";
        }
        return length > 500 ? "Keep the description within 500 characters." : undefined;
      },
    });
    return value?.trim() || undefined;
  }

  private async askTarget(): Promise<SkillTarget | undefined> {
    const picked = await vscode.window.showQuickPick<SkillTargetQuickPickItem>(
      SKILL_TARGETS.map((option) => ({
        label: option.label,
        description: option.detail,
        target: option.target,
      })),
      {
        title: "Create Skill from Conversation — 3/3",
        placeHolder: "Choose where this project Skill should be installed",
        ignoreFocusOut: true,
      }
    );
    return picked?.target;
  }

  private async approveValidation(content: string, name: string): Promise<"approved" | "review" | "cancelled"> {
    const issues = validateSkill(content, name);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length > 0) {
      const choice = await vscode.window.showErrorMessage(
        `Context Control: Skill was not saved. ${errors.map((issue) => issue.message).join(" ")}`,
        "Review Draft"
      );
      return choice === "Review Draft" ? "review" : "cancelled";
    }
    const warnings = issues.filter((issue) => issue.severity === "warning");
    if (warnings.length === 0) {
      return "approved";
    }
    const warningChoice = await vscode.window.showWarningMessage(
      `Context Control found ${warnings.length} warning(s): ${warnings
        .map((issue) => issue.message)
        .join(" ")}`,
      { modal: true },
      "Save Anyway",
      "Review Draft"
    );
    return warningChoice === "Save Anyway" ? "approved" : warningChoice === "Review Draft" ? "review" : "cancelled";
  }
}


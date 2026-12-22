import * as path from "path";
import * as vscode from "vscode";
import { stringify, parseDocument } from "yaml";
import { inspectSkill, doctorMarkdown, testTriggerWithModel, type PromptCase } from "./doctor";
import { modelAdapter } from "../review/controller";
import { logError } from "../core/log";

export async function runSkillDoctor(): Promise<void> {
  try {
    const active = vscode.window.activeTextEditor?.document;
    const chosen = active?.uri.scheme === "file" && path.basename(active.uri.fsPath) === "SKILL.md" ? active.uri :
      (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Skill Markdown": ["md"] }, title: "Choose SKILL.md for Skill Doctor" }))?.[0];
    if (!chosen) return;
    const document = await vscode.workspace.openTextDocument(chosen);
    if (document.isDirty) throw new Error("Save the Skill first so references and the report use the same version.");
    const examples: PromptCase[] = [];
    for (const shouldTrigger of [true, false]) {
      const prompt = await vscode.window.showInputBox({ title: "Skill Doctor — optional prompt check", prompt: shouldTrigger ? "Example that SHOULD activate this Skill (leave empty to skip)" : "Example that should NOT activate this Skill (leave empty to skip)", ignoreFocusOut: true });
      if (prompt === undefined) return;
      if (prompt.trim()) examples.push({ prompt: prompt.trim(), shouldTrigger });
    }
    const report = inspectSkill(chosen.fsPath, examples);
    let modelSection = "";
    if (examples.length && vscode.lm?.selectChatModels) {
      const mode = await vscode.window.showQuickPick(["Local wording checks only", "Also test with an AI model (opt-in)"], { title: "Prompt test mode" });
      if (!mode) return;
      if (mode === "Also test with an AI model (opt-in)") {
        const models = await vscode.lm.selectChatModels({});
        const model = (await vscode.window.showQuickPick(models.map((model) => ({ label: model.name, description: model.vendor, model })), { title: "Select model for one activation-test request" }))?.model;
        if (!model) return;
        const frontmatter = document.getText().match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
        const description = frontmatter ? parseDocument(frontmatter[1]).get("description") : undefined;
        if (typeof description !== "string") throw new Error("Fix the description before running a model activation test.");
        if (await vscode.window.showInformationMessage(`Send the Skill description and ${examples.length} example prompts to ${model.name}? One request; provider quota/billing applies. Remote providers receive this text.`, { modal: true }, "Test Prompts") !== "Test Prompts") return;
        const results = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Context Control: testing Skill activation", cancellable: true }, (_, token) => {
          const adapter = modelAdapter(model, token);
          return testTriggerWithModel(description, examples, (prompt) => adapter.request(prompt, token));
        });
        modelSection = ["", "## Selected-model activation check", "", `Model: ${model.vendor}/${model.id}. One classification request; this does not prove automatic activation in every host or future conversation.`, "", ...results.map((item) => `- ${item.passed ? "PASS" : "MISMATCH"}: ${JSON.stringify(item.prompt)} — model ${item.predicted ? "would activate" : "would not activate"}`), ""].join("\n");
      }
    }
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ content: doctorMarkdown(report) + modelSection, language: "markdown" }), { preview: false });
    const action = await vscode.window.showInformationMessage("Skill Doctor finished. Edit the original Skill or create an improved trigger in the editor; changes remain unsaved for review.", "Edit Skill", "Improve Trigger");
    if (!action) return;
    await vscode.window.showTextDocument(document, { preview: false });
    if (action !== "Improve Trigger") return;
    const before = document.getText();
    const match = before.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) throw new Error("Fix the YAML front matter manually before improving the trigger.");
    const metadata = parseDocument(match[1]);
    if (metadata.errors.length || metadata.warnings.length) throw new Error("Fix the YAML errors first.");
    const next = await vscode.window.showInputBox({ title: "Improve Skill trigger", prompt: "Describe the concrete task, inputs and when to activate", value: String(metadata.get("description") ?? ""), validateInput: (value) => value.trim().length >= 20 && value.length <= 500 ? undefined : "Use 20–500 characters.", ignoreFocusOut: true });
    if (!next) return;
    if (document.getText() !== before) throw new Error("Skill changed while editing the trigger. Run Skill Doctor again.");
    metadata.set("description", next.trim());
    const replacement = `---\n${metadata.toString() || stringify({ description: next.trim() })}---\n`;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(match[0].length)), replacement);
    if (!await vscode.workspace.applyEdit(edit)) throw new Error("The editor could not apply the trigger change.");
  } catch (error) {
    logError("Skill Doctor failed", error);
    void vscode.window.showErrorMessage(`Context Control: ${error instanceof Error ? error.message : "Skill Doctor failed."}`);
  }
}

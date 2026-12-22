import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { SkillExporter } from "./exporter";
import { SKILL_TARGETS } from "./targets";
import { exportSkillDirectory, readSkillArchive, skillMetadataName, replaceSkillManifest } from "./archive";
import { validateSkill } from "./validator";
import { logError } from "../core/log";
import type { SkillWorkspaceSelection } from "./wizard";

export class SkillSharing {
  constructor(private readonly selectWorkspace: () => Promise<SkillWorkspaceSelection>) {}

  async export(): Promise<void> {
    try {
      const chosen = await vscode.window.showOpenDialog({ canSelectMany: false, canSelectFolders: false, filters: { "Skill manifest": ["md"] }, title: "Select SKILL.md to export with its supporting files" });
      if (!chosen?.[0]) return;
      if (path.basename(chosen[0].fsPath) !== "SKILL.md") throw new Error("Select the Skill's SKILL.md file.");
      const initialData = await exportSkillDirectory(path.dirname(chosen[0].fsPath));
      const bundle = await readSkillArchive(initialData);
      const preview = await vscode.workspace.openTextDocument({ content: bundle.content, language: "markdown" });
      await vscode.window.showTextDocument(preview, { preview: false });
      const approval = await vscode.window.showWarningMessage(
        `Export ${bundle.files.size} Skill files: ${[...bundle.files.keys()].join(", ")}? Edits to the manifest preview will be included. Supporting files use the captured snapshot; save resource changes and restart export to refresh them. Review all files for private details before sharing.`,
        { modal: true }, "Export ZIP"
      );
      if (approval !== "Export ZIP" || preview.isClosed) return;
      const content = preview.getText();
      const issues = validateSkill(content, bundle.name);
      if (issues.some((issue) => issue.severity === "error")) throw new Error(issues.map((issue) => issue.message).join(" "));
      if (issues.length && await vscode.window.showWarningMessage(issues.map((issue) => issue.message).join(" "), { modal: true }, "Export Anyway") !== "Export Anyway") return;
      const data = await replaceSkillManifest(bundle, content);
      const destination = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(path.dirname(path.dirname(chosen[0].fsPath)), `${bundle.name}.zip`)), filters: { "Skill archive": ["zip"] } });
      if (!destination) return;
      const outputRelative = path.relative(path.dirname(chosen[0].fsPath), destination.fsPath);
      if (!/\.zip$/i.test(destination.fsPath) || (!outputRelative.startsWith("..") && !path.isAbsolute(outputRelative))) throw new Error("Save the ZIP outside the Skill folder, using a .zip filename.");
      // A completed archive is already in memory; never silently overwrite a file.
      if (fs.existsSync(destination.fsPath)) {
        if (await vscode.window.showWarningMessage("Replace the existing export archive?", { modal: true }, "Replace") !== "Replace") return;
        const stat = fs.lstatSync(destination.fsPath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1) throw new Error("Choose a regular archive destination.");
        fs.writeFileSync(destination.fsPath, data);
      } else fs.writeFileSync(destination.fsPath, data, { flag: "wx" });
      void vscode.window.showInformationMessage("Context Control: Skill ZIP exported.");
    } catch (error) { this.error(error); }
  }

  async import(): Promise<void> {
    try {
      const resolved = await this.selectWorkspace();
      if (resolved.cancelled) return;
      if (!resolved.root) throw new Error("Open a project folder before importing a Skill.");
      const chosen = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Skill ZIP or Markdown": ["zip", "md"] }, title: "Import a Skill" });
      if (!chosen?.[0]) return;
      if (fs.statSync(chosen[0].fsPath).size > 5 * 1024 * 1024) throw new Error("Skill input exceeds 5 MB.");
      const data = fs.readFileSync(chosen[0].fsPath);
      const bundle = /\.zip$/i.test(chosen[0].fsPath)
        ? await readSkillArchive(data)
        : path.basename(chosen[0].fsPath) === "SKILL.md" ? await readSkillArchive(await exportSkillDirectory(path.dirname(chosen[0].fsPath)))
        : { name: skillMetadataName(data.toString("utf8")), content: data.toString("utf8"), files: new Map([["SKILL.md", data]]) };
      const target = await vscode.window.showQuickPick(SKILL_TARGETS.map((item) => ({ label: item.label, description: item.detail, target: item.target })), { title: "Install Skill for" });
      if (!target) return;
      const preview = await vscode.workspace.openTextDocument({ content: bundle.content, language: "markdown" });
      await vscode.window.showTextDocument(preview, { preview: false });
      const approve = await vscode.window.showInformationMessage(`Review and edit the imported Skill, then choose Install. ${bundle.files.size} file(s): ${[...bundle.files.keys()].join(", ")}. Scripts are copied but never executed.`, "Install Skill", "Cancel");
      if (approve !== "Install Skill" || preview.isClosed) return;
      const content = preview.getText();
      const issues = validateSkill(content, bundle.name);
      if (issues.some((issue) => issue.severity === "error")) throw new Error(issues.map((issue) => issue.message).join(" "));
      if (issues.length && await vscode.window.showWarningMessage(issues.map((issue) => issue.message).join(" "), { modal: true }, "Install Anyway") !== "Install Anyway") return;
      const exporter = new SkillExporter();
      const destination = exporter.destination(resolved.root, target.target, bundle.name);
      const folder = path.dirname(destination);
      const existing = fs.existsSync(folder);
      // Replacing a single manifest is supported; replacing a directory tree
      // could leave stale executable resources, so ask for a new name instead.
      if (existing && (bundle.files.size > 1 || fs.readdirSync(folder).some((file) => file !== "SKILL.md"))) {
        throw new Error("This Skill folder already exists and has supporting resources. Import into a new Skill folder instead of merging files.");
      }
      if (vscode.workspace.textDocuments.some((document) => document.isDirty && document.uri.scheme === "file" && path.relative(document.uri.fsPath, destination) === "")) throw new Error("Save or revert the existing Skill's unsaved editor changes first.");
      if (existing && await vscode.window.showWarningMessage("Replace the existing Skill manifest?", { modal: true }, "Replace") !== "Replace") return;
      if (bundle.files.size === 1) exporter.write(resolved.root, target.target, bundle.name, content, existing);
      else {
        const parent = path.dirname(folder);
        fs.mkdirSync(parent, { recursive: true });
        exporter.destination(resolved.root, target.target, bundle.name);
        const staging = fs.mkdtempSync(path.join(parent, ".skill-import-"));
        try {
          for (const [relative, bytes] of bundle.files) {
            const file = path.join(staging, ...relative.split("/"));
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, relative === "SKILL.md" ? content : bytes, { flag: "wx" });
          }
          if (fs.existsSync(folder)) throw new Error("Skill destination appeared during import. Nothing was replaced.");
          exporter.destination(resolved.root, target.target, bundle.name);
          fs.renameSync(staging, folder);
        } finally { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); }
      }
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(destination), { preview: false });
      void vscode.window.showInformationMessage("Context Control: Skill installed. Start a new agent session to discover it.");
    } catch (error) { this.error(error); }
  }

  private error(error: unknown): void {
    logError("Skill sharing failed", error);
    void vscode.window.showErrorMessage(`Context Control: ${error instanceof Error ? error.message : "Skill sharing failed."}`);
  }
}

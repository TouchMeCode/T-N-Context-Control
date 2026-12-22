import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { captureSnapshot } from "./snapshot";
import type { CheckResult } from "./types";

/** Runs only the user's explicitly selected npm scripts, using visible VS Code tasks. */
export async function runProjectChecks(root: string, token: vscode.CancellationToken, files?: string[]): Promise<CheckResult[]> {
  if (!vscode.workspace.isTrusted) throw new Error("Project checks require a trusted workspace.");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  const scripts = ["compile", "test", "lint"].filter((name) => typeof manifest.scripts?.[name] === "string");
  if (!scripts.length) throw new Error("No npm compile, test or lint scripts found. Attach external check evidence to the exported report manually.");
  const selected = await vscode.window.showQuickPick(scripts.map((name) => ({ label: name, description: manifest.scripts![name], picked: true })), { canPickMany: true, title: "Select project checks to run" });
  if (!selected?.length) return [];
  if (await vscode.window.showWarningMessage(`Run project scripts in ${path.basename(root)}? Scripts and npm lifecycle hooks execute project code.\n${selected.map((item) => `${item.label}: ${item.description}`).join("\n")}`, { modal: true }, "Run Checks") !== "Run Checks") return [];
  const before = await captureSnapshot(root, files);
  const folder = vscode.workspace.workspaceFolders?.find((item) => path.relative(item.uri.fsPath, root) === "");
  if (!folder) throw new Error("The review workspace was closed.");
  const results: CheckResult[] = [];
  for (const name of ["compile", "test", "lint"]) {
    if (!selected.some((item) => item.label === name)) { results.push({ name, status: "not-run" }); continue; }
    if (token.isCancellationRequested) { results.push({ name, status: "cancelled" }); continue; }
    const task = new vscode.Task({ type: "context-control-check", check: name }, folder, `Review: ${name}`, "Context Control", new vscode.ShellExecution("npm", ["run", name], { cwd: root }), []);
    const result = await new Promise<CheckResult>((resolve) => {
      let execution: vscode.TaskExecution | undefined;
      let settled = false;
      let cancelRequested = false;
      const finish = (result: CheckResult) => {
        if (settled) return;
        settled = true;
        finished.dispose(); ended.dispose(); cancelled.dispose(); clearTimeout(timer);
        resolve({ ...result, at: new Date().toISOString(), snapshotId: before.id });
      };
      const finished = vscode.tasks.onDidEndTaskProcess((event) => {
        if (event.execution === execution) finish({ name, status: cancelRequested ? "cancelled" : event.exitCode === 0 ? "passed" : "failed", exitCode: event.exitCode });
      });
      const ended = vscode.tasks.onDidEndTask((event) => {
        if (event.execution === execution) setTimeout(() => finish({ name, status: cancelRequested ? "cancelled" : "failed", output: "Task ended without a process exit status." }), 50);
      });
      const cancelled = token.onCancellationRequested(() => { cancelRequested = true; execution?.terminate(); });
      const timer = setTimeout(() => { cancelRequested = true; execution?.terminate(); finish({ name, status: "cancelled", output: "Check exceeded the 10-minute limit." }); }, 10 * 60 * 1000);
      void vscode.tasks.executeTask(task).then((started) => { execution = started; if (cancelRequested) execution.terminate(); }, () => finish({ name, status: "failed", output: "The check task could not start." }));
    });
    results.push(result);
  }
  // Results are marked stale by captureSnapshot if the check mutated the source.
  return results;
}

import * as fs from "fs";
import * as path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { createHash } from "crypto";
import { credentialLabels } from "../skills/validator";
import { isPrivatePath as privateReviewPath } from "../core/privatePaths";
import type { ReviewSnapshot, ReviewFile, CheckResult } from "./types";

const run = promisify(execFile);
const MAX_CONTENT = 180_000;
export { privateReviewPath };

async function git(root: string, args: string[]): Promise<string> {
  const result = await run("git", ["-c", "core.quotepath=false", "-c", "core.fsmonitor=false", "--literal-pathspecs", "--no-pager", ...args], { cwd: root, timeout: 15_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
  return result.stdout;
}

export function readReviewFile(root: string, name: string): ReviewFile {
  if (!name || name.includes("\\") || path.isAbsolute(name) || name.split("/").some((part) => !part || part === "." || part === "..") || privateReviewPath(name)) {
    throw new Error(`Choose a regular workspace source file, not private configuration: ${name}`);
  }
  const file = path.resolve(root, ...name.split("/"));
  const realRoot = fs.realpathSync(root);
  let current = realRoot;
  for (const part of name.split("/")) {
    current = path.join(current, part);
    try { if (fs.lstatSync(current).isSymbolicLink()) throw new Error("Linked review files are not supported."); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return { path: name, content: "", deleted: true }; throw error; }
  }
  const relative = path.relative(realRoot, fs.realpathSync(file));
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Review file escaped the workspace.");
  const stat = fs.statSync(file);
  if (stat.nlink > 1) throw new Error(`Hard-linked review files are not supported: ${name}`);
  if (!stat.isFile() || stat.size > 256 * 1024) throw new Error(`Review file exceeds 256 KB or is not a file: ${name}`);
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0)) throw new Error(`Binary review files are not supported: ${name}`);
  return { path: name, content: bytes.toString("utf8") };
}

/** Capture HEAD vs tracked working tree plus untracked files, or explicit files. */
export async function captureSnapshot(root: string, requested?: string[], checks: CheckResult[] = []): Promise<ReviewSnapshot> {
  const top = (await git(root, ["rev-parse", "--show-toplevel"])).trim();
  if (path.relative(fs.realpathSync(root), fs.realpathSync(top)) !== "") throw new Error("Select the Git repository root for review.");
  const head = (await git(root, ["rev-parse", "HEAD"])).trim();
  const changed = (await git(root, ["diff", "--no-ext-diff", "--no-textconv", "--name-only", "-z", "--no-renames", "HEAD", "--"])).split("\0").filter(Boolean);
  const untracked = (await git(root, ["ls-files", "--others", "--exclude-standard", "-z"])).split("\0").filter(Boolean);
  const names = [...new Set(requested?.length ? requested : [...changed, ...untracked])];
  if (!names.length) throw new Error("No changes found. Select source files explicitly to review committed code.");
  if (names.length > 30) throw new Error("Review is limited to 30 files. Select a smaller set; no files were silently omitted.");
  const diskFiles = names.map((name) => readReviewFile(root, name));
  if (diskFiles.some((file) => file.deleted && !changed.includes(file.path))) throw new Error("A selected source file does not exist and is not a tracked deletion.");
  const files = await Promise.all(diskFiles.map(async (file) => {
    if (!file.deleted) return file;
    const content = await git(root, ["show", `HEAD:${file.path}`]);
    if (Buffer.byteLength(content, "utf8") > 256 * 1024 || content.includes("\0")) throw new Error(`Deleted source exceeds 256 KB or is binary: ${file.path}`);
    return { ...file, content };
  }));
  const diff = await git(root, ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--unified=3", "HEAD", "--", ...names]);
  if ((await git(root, ["rev-parse", "HEAD"])).trim() !== head || JSON.stringify(names.map((name) => readReviewFile(root, name))) !== JSON.stringify(diskFiles)) throw new Error("Source changed while capturing the review. Try again with a stable working tree.");
  const text = JSON.stringify({ head, files, diff });
  if (text.length > MAX_CONTENT) throw new Error("Review context exceeds 180,000 characters. Select fewer files; nothing was trimmed.");
  if (files.some((file) => credentialLabels(file.content).length > 0) || credentialLabels(diff).length) throw new Error("Possible credentials detected in the review context. Remove them before exporting or requesting an AI review.");
  const id = createHash("sha256").update(text).digest("hex").slice(0, 24);
  return { id, head, files, diff, checks: checks.map((check) => check.snapshotId === id ? check : { ...check, status: "not-run", output: "Previous check does not match this snapshot." }), capturedAt: new Date().toISOString() };
}

export function snapshotText(snapshot: ReviewSnapshot): string {
  return JSON.stringify({ snapshotId: snapshot.id, head: snapshot.head, diff: snapshot.diff, files: snapshot.files.map((file) => ({ path: file.path, deleted: file.deleted ?? false, lines: file.content.split(/\r?\n/).map((line, index) => `${index + 1}: ${line}`).join("\n") })), checks: snapshot.checks });
}

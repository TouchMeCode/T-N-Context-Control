import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import type { Readable } from "stream";
import { parse } from "yaml";
import { validateSkill, credentialLabels } from "./validator";
import { isPrivatePath } from "../core/privatePaths";

const MAX_ARCHIVE_BYTES = 5 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 100;

export interface SkillBundle {
  name: string;
  content: string;
  files: Map<string, Buffer>;
}

export function skillMetadataName(content: string): string {
  const errors = validateSkill(content).filter((issue) => issue.severity === "error");
  if (errors.length) throw new Error(errors.map((issue) => issue.message).join(" "));
  return (parse(content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)![1]) as { name: string }).name;
}

function safeArchivePath(value: string): boolean {
  return value.length > 0 && value.length < 240 && !value.includes("\\") &&
    !value.split("/").some((part) => !part || part === "." || part === ".." ||
      /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}

/** No extraction to disk: validate names, sizes and symlinks before reading. */
export async function readSkillArchive(data: Buffer): Promise<SkillBundle> {
  if (data.length > MAX_ARCHIVE_BYTES) throw new Error("Skill archive exceeds 5 MB.");
  const archive = await JSZip.loadAsync(data, { createFolders: false });
  if (Object.keys(archive.files).length > 200) throw new Error("Skill archive has too many directory entries.");
  const entries = Object.values(archive.files).filter((entry) => !entry.dir);
  if (entries.length === 0 || entries.length > MAX_FILES) throw new Error("Skill archive must contain 1–100 files.");
  let total = 0;
  const files = new Map<string, Buffer>();
  const names = new Set<string>();
  for (const entry of entries) {
    const original = (entry as JSZip.JSZipObject & { unsafeOriginalName?: string }).unsafeOriginalName ?? entry.name;
    const mode = typeof entry.unixPermissions === "number" ? entry.unixPermissions : parseInt(entry.unixPermissions ?? "0", 8);
    if (!safeArchivePath(original) || original !== entry.name || (mode & 0o170000) === 0o120000) {
      throw new Error("Skill archive contains an unsafe path or symbolic link.");
    }
    const key = original.toLowerCase();
    if (names.has(key)) throw new Error("Skill archive contains conflicting filenames.");
    names.add(key);
    // Check the ZIP directory size before inflation; also enforce the streamed
    // actual byte count, rather than trusting ZIP metadata for a memory limit.
    const claimed = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (claimed !== undefined && claimed + total > MAX_EXPANDED_BYTES) throw new Error("Expanded Skill exceeds 2 MB.");
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = entry.nodeStream() as Readable;
      stream.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_EXPANDED_BYTES) { stream.destroy(new Error("Expanded Skill exceeds 2 MB.")); return; }
        chunks.push(chunk);
      });
      stream.on("error", reject);
      stream.on("end", resolve);
    });
    files.set(original, Buffer.concat(chunks));
  }
  const manifests = [...files.keys()].filter((file) => file === "SKILL.md" || /^[^/]+\/SKILL\.md$/.test(file));
  if (manifests.length !== 1) throw new Error("Archive must contain exactly one root SKILL.md or <skill-name>/SKILL.md.");
  const manifest = manifests[0];
  const prefix = manifest.slice(0, -"SKILL.md".length);
  if ([...files.keys()].some((file) => !file.startsWith(prefix))) throw new Error("Archive contains files outside its Skill folder.");
  const relativeFiles = new Map([...files].map(([file, bytes]) => [file.slice(prefix.length), bytes]));
  const content = files.get(manifest)!.toString("utf8");
  const name = skillMetadataName(content);
  if (prefix && prefix !== `${name}/`) throw new Error("Skill directory must match its metadata name.");
  for (const [file, bytes] of relativeFiles) {
    if (credentialLabels(bytes.toString("utf8")).length || isPrivatePath(file)) {
      throw new Error(`Possible credentials in ${file}; remove them before sharing.`);
    }
  }
  return { name, content, files: relativeFiles };
}

/** Encode the text the user actually reviewed, retaining the captured resources. */
export async function replaceSkillManifest(bundle: SkillBundle, content: string): Promise<Buffer> {
  const errors = validateSkill(content, bundle.name).filter((issue) => issue.severity === "error");
  if (errors.length) throw new Error(errors.map((issue) => issue.message).join(" "));
  const archive = new JSZip();
  for (const [file, bytes] of bundle.files) archive.file(file, file === "SKILL.md" ? Buffer.from(content, "utf8") : bytes);
  const data = await archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  await readSkillArchive(data);
  return data;
}

/** Include supporting resources, but never linked files, private config or huge trees. */
export async function exportSkillDirectory(directory: string): Promise<Buffer> {
  const root = fs.realpathSync(directory);
  const archive = new JSZip();
  let total = 0;
  let count = 0;
  let entryCount = 0;
  function visit(folder: string, prefix = ""): void {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (++entryCount > 200) throw new Error("Skill has too many directory entries.");
      const relative = prefix + entry.name;
      if (!safeArchivePath(relative) || entry.isSymbolicLink()) throw new Error("Skill contains an unsafe filename or linked resource.");
      if ([".git", "node_modules", "__pycache__"].includes(entry.name)) throw new Error("Remove repository, dependency and cache folders before exporting a Skill.");
      const file = path.join(folder, entry.name);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) { visit(file, `${relative}/`); continue; }
      if (!stat.isFile() || stat.nlink > 1) throw new Error("Only regular, unlinked Skill files can be exported.");
      total += stat.size;
      count += 1;
      if (total > MAX_EXPANDED_BYTES || count > MAX_FILES) throw new Error("Skill exceeds 2 MB or 100 files.");
      archive.file(relative, fs.readFileSync(file));
    }
  }
  visit(root);
  const data = await archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  await readSkillArchive(data);
  return data;
}

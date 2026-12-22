import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";
import { slugifySkillName } from "./generator";
import { skillRelativePath } from "./targets";
import type { SkillTarget } from "./types";

export class SkillExporter {
  destination(workspaceRoot: string, target: SkillTarget, name: string): string {
    const root = path.resolve(workspaceRoot);
    const destination = path.resolve(root, skillRelativePath(target, slugifySkillName(name)));
    const relative = path.relative(root, destination);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Skill destination escaped the selected workspace.");
    }
    // Resolve the workspace itself, but never follow links below it. A lexical
    // path check alone allows .agents or SKILL.md to point outside the project.
    let current = root;
    const segments = relative.split(path.sep);
    for (let index = 0; index < segments.length; index += 1) {
      current = path.join(current, segments[index]);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(current);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") {
          break;
        }
        throw err;
      }
      if (stat.isSymbolicLink()) {
        throw new Error("Skill destination contains a symbolic link or junction. Choose a regular project directory.");
      }
      if (index < segments.length - 1 ? !stat.isDirectory() : !stat.isFile()) {
        throw new Error("Skill destination contains an incompatible file or directory.");
      }
      if (index === segments.length - 1 && stat.nlink > 1) {
        throw new Error("Skill destination is a hard-linked file. Choose a regular file.");
      }
    }
    return destination;
  }

  exists(workspaceRoot: string, target: SkillTarget, name: string): boolean {
    return fs.existsSync(this.destination(workspaceRoot, target, name));
  }

  write(
    workspaceRoot: string,
    target: SkillTarget,
    name: string,
    content: string,
    overwrite = false
  ): string {
    const destination = this.destination(workspaceRoot, target, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    // Recheck after creating directories and use atomic replacement so a failed
    // write cannot truncate an existing Skill.
    this.destination(workspaceRoot, target, name);
    if (!overwrite) {
      fs.writeFileSync(destination, content, { encoding: "utf-8", flag: "wx" });
    } else {
      const temporary = path.join(path.dirname(destination), `.skill-${randomUUID()}.tmp`);
      try {
        fs.writeFileSync(temporary, content, { encoding: "utf-8", flag: "wx" });
        this.destination(workspaceRoot, target, name);
        fs.renameSync(temporary, destination);
      } finally {
        if (fs.existsSync(temporary)) {
          fs.unlinkSync(temporary);
        }
      }
    }
    return destination;
  }
}


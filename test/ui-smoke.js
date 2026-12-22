// Optional interactive release QA against the installed extension. The fixture
// is synthetic and the exact Codex session file is removed when this run ends.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { validateSkill } = require("../out/skills/validator");

async function main() {
  const cache = path.resolve(__dirname, "..", ".vscode-test");
  fs.mkdirSync(cache, { recursive: true });
  const root = fs.mkdtempSync(path.join(cache, "ui-release-"));
  const sessionRoot = path.join(os.homedir(), ".codex", "sessions");
  fs.mkdirSync(sessionRoot, { recursive: true });
  const session = path.join(sessionRoot, `tn-release-smoke-${randomUUID()}.jsonl`);
  const records = [
    { type: "session_meta", payload: { cwd: root } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "Review releases for privacy leaks and run the relevant tests. ตรวจรีลีสก่อนเผยแพร่" }] } },
    { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Inspect the packaged extension and verify all release checks." }] } },
  ];
  fs.writeFileSync(session, records.map((record) => JSON.stringify(record)).join("\n") + "\n", { flag: "wx" });
  const input = path.join(root, "RELEASE-UI-TEST.txt");
  fs.writeFileSync(input, "Synthetic release QA workspace.\nRun Context Control: Create Skill from Conversation.\nName: ui-release-review\nDescription: Review releases for privacy leaks and missing verification.\nTarget: Universal\nAdd UI_SMOKE_EDIT_VERIFIED to the editable preview before Save Skill.\n");
  const destination = path.join(root, ".agents", "skills", "ui-release-review", "SKILL.md");
  console.log(`UI ROOT: ${root}`);
  try {
    const launch = spawnSync("code", ["--new-window", root, input], { shell: process.platform === "win32", encoding: "utf8" });
    if (launch.status !== 0) throw new Error(launch.stderr || "Could not open VS Code");
    const deadline = Date.now() + 15 * 60 * 1000;
    while (!fs.existsSync(destination) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.ok(fs.existsSync(destination), "UI smoke did not save before timeout");
    const content = fs.readFileSync(destination, "utf8");
    assert.match(content, /UI_SMOKE_EDIT_VERIFIED/);
    assert.match(content, /ตรวจรีลีสก่อนเผยแพร่/);
    assert.deepEqual(validateSkill(content, "ui-release-review"), []);
    console.log("UI SMOKE PASS: installed command, actual dialogs, edited draft, and saved valid Skill.");
    console.log(`Saved fixture: ${destination}`);
  } finally {
    fs.unlinkSync(session);
    console.log("Removed the synthetic Codex session; the QA workspace remains under .vscode-test.");
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });

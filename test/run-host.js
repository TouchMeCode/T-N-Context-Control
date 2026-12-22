const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { runTests } = require("@vscode/test-electron");

async function main() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cc-release-host-"));
  const root = path.join(temporary, "project-a");
  const other = path.join(temporary, "project-b");
  const home = path.join(temporary, "home");
  for (const folder of [root, other, home]) fs.mkdirSync(folder, { recursive: true });
  const sessions = path.join(home, ".codex", "sessions", "2026", "11", "23");
  fs.mkdirSync(sessions, { recursive: true });
  for (const [name, cwd, text] of [["project-a", root, "Review releases and verify privacy. ตรวจรีลีสก่อนเผยแพร่"], ["project-b", other, "OTHER_PROJECT_MUST_NOT_APPEAR"]]) {
    const records = [
      { type: "session_meta", payload: { cwd } },
      { type: "turn_context", payload: { model: "test-model" } },
      { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } },
      { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Inspect the package and run the test suite before release." }] } },
    ];
    fs.writeFileSync(path.join(sessions, `${name}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n");
  }
  const workspace = path.join(temporary, "release-test.code-workspace");
  fs.writeFileSync(workspace, JSON.stringify({ folders: [{ path: root }, { path: other }], settings: { "contextControl.adapters": ["codex"] } }));
  try {
    const isolatedEnvironment = Object.fromEntries(
      Object.keys(process.env).filter((name) => name.startsWith("VSCODE_")).map((name) => [name, undefined])
    );
    await runTests({
      vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH || undefined,
      version: process.env.VSCODE_TEST_VERSION || "stable",
      extensionDevelopmentPath: path.resolve(__dirname, ".."),
      extensionTestsPath: path.resolve(__dirname, "host", "index.js"),
      extensionTestsEnv: { ...isolatedEnvironment, CC_TEST_ROOT: root, CC_TEST_OTHER: other, USERPROFILE: home, HOME: home, ELECTRON_RUN_AS_NODE: undefined },
      launchArgs: [workspace, "--disable-extensions", "--disable-extension", "github.copilot-chat", "--disable-extension", "github.copilot", "--skip-welcome", "--skip-release-notes", "--disable-workspace-trust", "--user-data-dir", path.join(temporary, "user-data"), "--extensions-dir", path.join(temporary, "extensions")],
    });
  } finally {
    // Only remove this run's randomly generated scratch directory.
    if (!process.env.CC_KEEP_TEST_FILES) {
      try {
        await fs.promises.rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch (error) {
        // Windows can retain editor log handles briefly after a successful run.
        // Do not turn a verified host pass into a product failure or hide the
        // original test failure just because scratch cleanup is delayed.
        if (!["EBUSY", "EPERM", "ENOTEMPTY"].includes(error.code)) throw error;
        console.warn(`Test scratch retained because VS Code still holds log files: ${temporary}`);
      }
    } else {
      console.log(`Test scratch retained at ${temporary}`);
    }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });

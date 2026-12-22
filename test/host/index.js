const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const vscode = require("vscode");
const { validateSkill } = require("../../out/skills/validator");
const { SkillExporter } = require("../../out/skills/exporter");

exports.run = async function run() {
  const root = process.env.CC_TEST_ROOT;
  const other = process.env.CC_TEST_OTHER;
  assert.ok(root && other, "Test workspace must be isolated");
  let passed = 0;
  async function check(label, runCheck) {
    await runCheck(); passed += 1; console.log(`HOST PASS ${passed}: ${label}`);
  }
  await check("bundled extension activates and registers every contributed command", async () => {
    const extension = vscode.extensions.getExtension("tn-control.tn-context-control");
    assert.ok(extension);
    await extension.activate();
    const commands = await vscode.commands.getCommands(true);
    for (const { command } of extension.packageJSON.contributes.commands) assert.ok(commands.includes(command), command);
    assert.equal(extension.packageJSON.version, require("../../package.json").version);
    if (vscode.lm?.registerTool && vscode.LanguageModelToolResult) {
      assert.ok(vscode.lm.tools.some((tool) => tool.name === "contextControl_reviewTeam"), "The main-chat review tool must actually be registered");
    }
  });
  await check("real Codex storage is scoped to the selected project", async () => {
    const { CodexAdapter } = require("../../out/adapters/codex");
    const adapter = new CodexAdapter();
    const sessions = await adapter.listSessions(root);
    assert.equal(sessions.length, 1);
    const messages = await adapter.parse(sessions[0]);
    assert.ok(messages.some((message) => message.content.includes("ตรวจรีลีส")));
    assert.ok(messages.every((message) => !message.content.includes("OTHER_PROJECT_MUST_NOT_APPEAR")));
  });

  // Drive only the dialog choices. Documents, editor edits, workspace lookup,
  // saving, and reopening all use the real VS Code Extension Host API.
  for (const target of ["universal", "codex", "claude", "gemini"]) {
    await check(`real editable preview and final document for ${target}`, async () => {
      let preview;
      const name = `host-${target}`;
      let input = 0;
      const windowOverrides = {
          showInputBox: async () => ++input === 1 ? name : "Review releases and verify the packaged extension before publication.",
          showQuickPick: async (items) => items.find((item) => item.target === target),
          showTextDocument: async (document, options) => {
            if (document.isUntitled) preview = document;
            return vscode.window.showTextDocument(document, options);
          },
          showInformationMessage: async (_message, ...actions) => {
            if (!actions.includes("Save Skill")) return undefined;
            assert.equal(preview.languageId, "markdown");
            const edit = new vscode.WorkspaceEdit();
            edit.insert(preview.uri, new vscode.Position(preview.lineCount, 0), "\nตรวจแก้ร่างด้วย editor จริงก่อนบันทึก\n");
            assert.equal(await vscode.workspace.applyEdit(edit), true);
            return "Save Skill";
          },
          showErrorMessage: async (message) => { throw new Error(message); },
          showWarningMessage: async (message) => { throw new Error(`Unexpected warning: ${message}`); },
      };
      // Read API properties lazily: spreading vscode.window invokes getters
      // for proposed APIs that this extension neither enables nor uses.
      const facade = {
        workspace: vscode.workspace,
        commands: vscode.commands,
        window: new Proxy(vscode.window, {
          get: (window, key) => Object.prototype.hasOwnProperty.call(windowOverrides, key)
            ? windowOverrides[key] : Reflect.get(window, key),
        }),
      };
      const modulePath = require.resolve("../../out/skills/wizard");
      delete require.cache[modulePath];
      const originalLoad = Module._load;
      Module._load = function(request, parent, isMain) { return request === "vscode" ? facade : originalLoad.call(this, request, parent, isMain); };
      let SkillWizard;
      try { ({ SkillWizard } = require(modulePath)); } finally { Module._load = originalLoad; }
      const { CodexAdapter } = require("../../out/adapters/codex");
      const adapter = new CodexAdapter();
      const messages = await adapter.parse((await adapter.listSessions(root))[0]);
      const wizard = new SkillWizard(async () => ({ cancelled: false, root }), async (selected) => {
        assert.equal(selected, root); return { source: "codex", messages };
      });
      await wizard.run();
      const saved = new SkillExporter().destination(root, target, name);
      const content = fs.readFileSync(saved, "utf8");
      assert.match(content, /ตรวจแก้ร่างด้วย editor จริง/);
      assert.doesNotMatch(content, /OTHER_PROJECT_MUST_NOT_APPEAR/);
      assert.deepEqual(validateSkill(content, name), []);
      assert.equal(path.relative(vscode.window.activeTextEditor.document.uri.fsPath, saved), "");
      assert.equal(fs.existsSync(path.join(other, path.relative(root, saved))), false);
      await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
      await vscode.window.showTextDocument(preview);
      await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    });
  }
  await check("existing handoff command exports full text to the active project", async () => {
    const file = path.join(root, "active.md");
    fs.writeFileSync(file, "Release host test\n");
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
    await vscode.commands.executeCommand("contextControl.handoff");
    const files = fs.readdirSync(path.join(root, ".ai-memory"));
    assert.equal(files.length, 1);
    const handoff = fs.readFileSync(path.join(root, ".ai-memory", files[0]), "utf8");
    assert.match(handoff, /ตรวจรีลีสก่อนเผยแพร่/);
    assert.doesNotMatch(handoff, /OTHER_PROJECT_MUST_NOT_APPEAR|\[trimmed\]/);
    assert.equal(fs.existsSync(path.join(other, ".ai-memory")), false);
  });
  await require("./release").run(root, other, check);
  console.log(`HOST RESULT: ${passed} passed on VS Code ${vscode.version}`);
  if (process.env.CC_UI_SMOKE === "1") {
    console.log(`UI SMOKE READY: ${root}`);
    const destination = new SkillExporter().destination(root, "universal", "ui-release-review");
    const deadline = Date.now() + 10 * 60 * 1000;
    while (!fs.existsSync(destination) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.ok(fs.existsSync(destination), "UI smoke must save the Skill before timeout");
    const content = fs.readFileSync(destination, "utf8");
    assert.match(content, /UI_SMOKE_EDIT_VERIFIED/);
    assert.deepEqual(validateSkill(content, "ui-release-review"), []);
    assert.doesNotMatch(content, /OTHER_PROJECT_MUST_NOT_APPEAR/);
    console.log("UI SMOKE PASS: actual registered command, Quick Inputs, edited preview, and Save Skill");
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
};

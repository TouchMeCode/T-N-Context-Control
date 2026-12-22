const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { execFileSync } = require("node:child_process");
const vscode = require("vscode");
const { SkillDraftGenerator } = require("../../out/skills/generator");
const { DEFAULT_TASKS } = require("../../out/review/engine");
const { captureSnapshot } = require("../../out/review/snapshot");
const { parse } = require("yaml");

function loadWithHost(file, overrides) {
  const resolved = require.resolve(file);
  delete require.cache[resolved];
  const facade = new Proxy(vscode, { get: (host, key) => key === "__esModule" ? true : Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : Reflect.get(host, key) });
  const original = Module._load;
  Module._load = function(request, parent, isMain) { return request === "vscode" ? facade : original.call(this, request, parent, isMain); };
  try { return require(resolved); } finally { Module._load = original; }
}
function windowWith(overrides) { return new Proxy(vscode.window, { get: (host, key) => Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : Reflect.get(host, key) }); }

exports.run = async function(root, other, check) {
  const content = new SkillDraftGenerator().generate({ name: "imported-review", description: "Review release artifacts and verify all supported workflows.", source: "codex", messages: [] });
  const source = path.join(other, "source-skill"); fs.mkdirSync(path.join(source, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(source, "SKILL.md"), content + "\nPRIVATE_BUSINESS_NOTE\n"); fs.writeFileSync(path.join(source, "scripts", "check.py"), "raise Exception('never execute')\n");
  const archive = path.join(other, "imported-review.zip");
  await check("Skill ZIP export and edited import use real documents and preserve resources", async () => {
    let mode = "export"; let preview;
    const { SkillSharing } = loadWithHost("../../out/skills/sharing", {
      window: windowWith({
        showOpenDialog: async () => [vscode.Uri.file(mode === "export" ? path.join(source, "SKILL.md") : archive)],
        showSaveDialog: async () => vscode.Uri.file(archive),
        showQuickPick: async (items) => items.find((item) => item.target === "gemini"),
        showTextDocument: async (document, options) => { if (document.isUntitled) preview = document; return vscode.window.showTextDocument(document, options); },
        showWarningMessage: async (_message, _options, ...actions) => {
          if (!actions.includes("Export ZIP")) return undefined;
          const original = preview.getText();
          const edit = new vscode.WorkspaceEdit();
          edit.replace(preview.uri, new vscode.Range(preview.positionAt(0), preview.positionAt(original.length)), original.replace("PRIVATE_BUSINESS_NOTE", "REMOVED_IN_PREVIEW"));
          assert.equal(await vscode.workspace.applyEdit(edit), true);
          return "Export ZIP";
        },
        showInformationMessage: async (_message, ...actions) => {
          if (!actions.includes("Install Skill")) return;
          const edit = new vscode.WorkspaceEdit(); edit.insert(preview.uri, new vscode.Position(preview.lineCount, 0), "\nImported and edited in the real editor.\n");
          assert.equal(await vscode.workspace.applyEdit(edit), true); return "Install Skill";
        },
        showErrorMessage: async (message) => { throw new Error(message); },
      }),
    });
    const sharing = new SkillSharing(async () => ({ cancelled: false, root }));
    await sharing.export(); assert.ok(fs.existsSync(archive)); mode = "import"; await sharing.import();
    const installed = path.join(root, ".gemini", "skills", "imported-review");
    assert.match(fs.readFileSync(path.join(installed, "SKILL.md"), "utf8"), /Imported and edited/);
    assert.match(fs.readFileSync(path.join(installed, "SKILL.md"), "utf8"), /REMOVED_IN_PREVIEW/);
    assert.doesNotMatch(fs.readFileSync(path.join(installed, "SKILL.md"), "utf8"), /PRIVATE_BUSINESS_NOTE/);
    assert.match(fs.readFileSync(path.join(installed, "scripts", "check.py"), "utf8"), /never execute/);
    assert.equal(fs.existsSync(path.join(root, ".agents", "skills", "imported-review")), false);
    assert.equal(fs.readdirSync(path.join(root, ".gemini", "skills")).some((name) => name.startsWith(".skill-import-")), false);
  });
  await check("Skill Doctor checks examples and edits the existing trigger without auto-saving", async () => {
    const file = path.join(root, ".gemini", "skills", "imported-review", "SKILL.md");
    const document = await vscode.workspace.openTextDocument(file); await vscode.window.showTextDocument(document);
    let input = 0;
    const { runSkillDoctor } = loadWithHost("../../out/skills/doctorCommand", {
      window: windowWith({
        showInputBox: async () => ["Review release artifacts", "Draw a bird", "Review the packaged release artifacts and catch integration regressions before publication."][input++],
        showQuickPick: async () => "Local wording checks only",
        showInformationMessage: async () => "Improve Trigger",
        showErrorMessage: async (message) => { throw new Error(message); },
      }),
    });
    await runSkillDoctor(); assert.equal(document.isDirty, true);
    const metadata = parse(document.getText().match(/^---\n([\s\S]*?)\n---/)[1]);
    assert.equal(metadata.description, "Review the packaged release artifacts and catch integration regressions before publication.");
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /catch integration regressions/);
    await document.save();
  });

  const git = (...args) => execFileSync("git", args, { cwd: root, windowsHide: true, encoding: "utf8" });
  git("init", "--quiet");
  const sourceFile = path.join(root, "review-source.js"); fs.writeFileSync(sourceFile, "export const value = 1;\n");
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "host-fixture", scripts: { compile: 'node -e "process.exit(0)"', test: 'node -e "process.exit(1)"' } }));
  git("add", "review-source.js", "package.json"); git("-c", "user.name=ReleaseTest", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "host fixture");
  fs.writeFileSync(sourceFile, "export const value = 2;\n");
  await check("Review Pack captures Git diff and exports to a real file without model calls", async () => {
    const output = path.join(root, "review-pack.md");
    let preview;
    const { ReviewController } = loadWithHost("../../out/review/controller", {
      window: windowWith({
        showQuickPick: async (items) => items.find((item) => item.mode === "files"),
        showOpenDialog: async () => [vscode.Uri.file(sourceFile)],
        showTextDocument: async (document, options) => { preview = document; return vscode.window.showTextDocument(document, options); },
        showInformationMessage: async (_message, ...actions) => {
          if (!actions.includes("Save Report")) return undefined;
          const original = preview.getText();
          const edit = new vscode.WorkspaceEdit();
          edit.replace(preview.uri, new vscode.Range(preview.positionAt(0), preview.positionAt(original.length)), original.replaceAll("value = 2", "REDACTED_BY_USER"));
          assert.equal(await vscode.workspace.applyEdit(edit), true);
          return "Save Report";
        },
        showSaveDialog: async () => vscode.Uri.file(output),
        showErrorMessage: async (message) => { throw new Error(message); },
      }),
    });
    await new ReviewController(async () => ({ cancelled: false, root }), path.resolve(__dirname, "../..")).pack();
    const report = fs.readFileSync(output, "utf8"); assert.match(report, /REDACTED_BY_USER/); assert.doesNotMatch(report, /value = 2/); assert.match(report, /Severity/); assert.match(report, /not run/);
    assert.doesNotMatch(report, /OTHER_PROJECT_MUST_NOT_APPEAR/);
  });
  await check("Real VS Code tasks collect compile pass, test failure and lint not-run", async () => {
    const { runProjectChecks } = loadWithHost("../../out/review/checks", {
      window: windowWith({ showQuickPick: async (items) => items, showWarningMessage: async () => "Run Checks" }),
    });
    const token = new vscode.CancellationTokenSource();
    try {
      const results = await runProjectChecks(root, token.token, ["review-source.js"]);
      assert.equal(results.find((item) => item.name === "compile").status, "passed");
      assert.equal(results.find((item) => item.name === "test").status, "failed");
      assert.equal(results.find((item) => item.name === "lint").status, "not-run");
      const snapshot = await captureSnapshot(root, ["review-source.js"], results);
      assert.equal(snapshot.checks.find((item) => item.name === "test").exitCode, 1);
    } finally { token.dispose(); }
  });
  await check("AI coordinator and main-chat tool flows use real editor APIs with a fake model transport", async () => {
    let requests = 0; let modelPicks = 0; let reports = [];
    const worker = { id: "worker", vendor: "test", name: "Test Worker", maxInputTokens: 100000, countTokens: async () => 100,
      sendRequest: async () => { requests++; return { text: (async function* () { yield '{"findings":[]}'; })() }; } };
    const lead = { ...worker, id: "lead", name: "Test Lead", sendRequest: async (messages) => { requests++; const text = messages[0].content[0].value; return { text: (async function* () { yield text.includes("You coordinate independent") ? JSON.stringify(DEFAULT_TASKS) : "Coordinator synthesis from test transport."; })() }; } };
    const { ReviewController, modelAdapter } = loadWithHost("../../out/review/controller", {
      lm: { selectChatModels: async () => [lead, worker] },
      LanguageModelChatMessage: vscode.LanguageModelChatMessage || { User: (value) => ({ content: [{ value }] }) },
      window: windowWith({
        showQuickPick: async (items) => items[0].mode ? items.find((item) => item.mode === "files") : items.find((item) => item.model === (modelPicks++ === 0 ? lead : worker)),
        showOpenDialog: async () => [vscode.Uri.file(sourceFile)],
        showInformationMessage: async (_message, _options, ...actions) => actions.includes("Start Review") ? "Start Review" : undefined,
        showTextDocument: async (document, options) => { reports.push(document.getText()); return vscode.window.showTextDocument(document, options); },
        showErrorMessage: async (message) => { throw new Error(message); },
      }),
    });
    const controller = new ReviewController(async () => ({ cancelled: false, root }), path.resolve(__dirname, "../.."));
    await controller.review(); assert.equal(requests, 5); assert.ok(reports.some((report) => report.includes("Coordinator synthesis")));
    const token = new vscode.CancellationTokenSource();
    try { const output = await controller.tool({ files: ["review-source.js"], tasks: DEFAULT_TASKS }, token.token); assert.equal(requests, 8); assert.match(output, /main chat remains coordinator/); }
    finally { token.dispose(); }
    const budgetToken = new vscode.CancellationTokenSource();
    try {
      const small = modelAdapter({ ...worker, maxInputTokens: 1 }, budgetToken.token);
      await assert.rejects(() => small.request("Budget check", budgetToken.token), /input budget/);
      assert.equal(requests, 8, "Oversize requests must not reach the model transport");
    } finally { budgetToken.dispose(); }
    const cancellation = new vscode.CancellationTokenSource();
    try {
      const hanging = modelAdapter({ ...worker, sendRequest: async () => new Promise(() => {}) }, cancellation.token);
      const request = hanging.request("Cancel this request", cancellation.token);
      setTimeout(() => cancellation.cancel(), 5);
      await assert.rejects(() => request, /cancelled/);
    } finally { cancellation.dispose(); }
    const oversizedToken = new vscode.CancellationTokenSource();
    let providerToken;
    try {
      const oversized = modelAdapter({ ...worker, sendRequest: async (_messages, _options, token) => { providerToken = token; return { text: (async function* () { yield "x".repeat(48001); })() }; } }, oversizedToken.token);
      await assert.rejects(() => oversized.request("Oversized output", oversizedToken.token), /48,000/);
      assert.equal(providerToken.isCancellationRequested, true, "Limit failure must cancel provider generation");
    } finally { oversizedToken.dispose(); }
    const originalSource = fs.readFileSync(sourceFile, "utf8");
    try {
      const changedWorker = { ...worker, sendRequest: async () => { fs.writeFileSync(sourceFile, "export const value = 99;\n"); return { text: (async function* () { yield '{"findings":[]}'; })() }; } };
      const { ReviewController: ChangedReviewController } = loadWithHost("../../out/review/controller", {
        lm: { selectChatModels: async () => [changedWorker] },
        LanguageModelChatMessage: vscode.LanguageModelChatMessage || { User: (value) => ({ content: [{ value }] }) },
        window: windowWith({ showQuickPick: async (items) => items[0], showInformationMessage: async () => "Start Review" }),
      });
      const changedController = new ChangedReviewController(async () => ({ cancelled: false, root }), path.resolve(__dirname, "../.."));
      const changedToken = new vscode.CancellationTokenSource();
      try { assert.match(await changedController.tool({ files: ["review-source.js"], tasks: DEFAULT_TASKS }, changedToken.token), /STALE SNAPSHOT/); }
      finally { changedToken.dispose(); }
    } finally { fs.writeFileSync(sourceFile, originalSource); }
  });
  await check("Editors without model APIs explain the fallback without making model requests", async () => {
    const errors = [];
    const { ReviewController } = loadWithHost("../../out/review/controller", {
      lm: undefined,
      window: windowWith({
        showQuickPick: async (items) => items.find((item) => item.mode === "files"),
        showOpenDialog: async () => [vscode.Uri.file(sourceFile)],
        showErrorMessage: async (message) => { errors.push(message); },
      }),
    });
    await new ReviewController(async () => ({ cancelled: false, root }), path.resolve(__dirname, "../..")).review();
    assert.equal(errors.length, 1); assert.match(errors[0], /MCP bridge/);
  });
  await check("Project Code Review Skill preserves all review requirements and correct provenance", async () => {
    const overrides = {
      window: windowWith({
        showInputBox: async (options) => options.value,
        showQuickPick: async (items) => items.find((item) => item.target === "universal"),
        showInformationMessage: async (_message, ...actions) => actions.includes("Save Skill") ? "Save Skill" : undefined,
        showErrorMessage: async (message) => { throw new Error(message); },
        showWarningMessage: async (message) => { throw new Error(message); },
      }),
    };
    loadWithHost("../../out/skills/wizard", overrides);
    const { ReviewController } = loadWithHost("../../out/review/controller", overrides);
    await new ReviewController(async () => ({ cancelled: false, root }), path.resolve(__dirname, "../..")).createSkill();
    const content = fs.readFileSync(path.join(root, ".agents", "skills", "project-code-review", "SKILL.md"), "utf8");
    for (const phrase of ["compile/test/lint", "critical, high, medium or low", "main chat consolidates", "Do not edit source", "project code-review template"]) assert.ok(content.includes(phrase), phrase);
    assert.doesNotMatch(content, /Drafted locally from a codex conversation/);
  });
};

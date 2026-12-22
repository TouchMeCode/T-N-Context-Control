const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { builtinModules } = require("node:module");
const { createHash } = require("node:crypto");
const JSZip = require("jszip");

async function main() {
  const file = process.argv[2];
  assert.ok(file, "Usage: node test/verify-vsix.js <release.vsix>");
  const data = fs.readFileSync(file);
  const zip = await JSZip.loadAsync(data, { checkCRC32: true });
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  for (const name of names) {
    assert.ok(!/(?:^|\/)(?:src|out|test|node_modules|\.ai-memory|\.git|\.vscode-test|\.github)\//.test(name), `Unexpected packaged content: ${name}`);
    assert.ok(!/\.(?:env|key|pem|map|log|vsix)$/.test(name), `Unexpected packaged file: ${name}`);
  }
  async function read(name) { assert.ok(zip.file(name), `Missing ${name}`); return zip.file(name).async("string"); }
  const manifest = JSON.parse(await read("extension/package.json"));
  const local = require("../package.json");
  assert.equal(manifest.version, local.version);
  assert.equal(manifest.publisher, "tn-control");
  assert.equal(manifest.main, "./dist/extension.js");
  assert.match(await read("extension.vsixmanifest"), new RegExp(`Version="${manifest.version.replace(/\./g, "\\.")}"`));
  assert.match(await read("extension/changelog.md"), new RegExp(`\\[${manifest.version.replace(/\./g, "\\.")}\\]`));
  assert.ok((await read("extension/LICENSE.txt")).length > 100);
  const notices = await read("extension/dist/THIRD_PARTY_NOTICES.md");
  for (const name of ["chokidar", "readdirp", "yaml", "jszip", "pako", "readable-stream"]) assert.ok(notices.includes(`## ${name} `));
  for (const name of ["extension.js", "review-mcp.js"]) {
    const bundled = await read(`extension/dist/${name}`);
    assert.equal(bundled, fs.readFileSync(path.join(__dirname, "..", "dist", name), "utf8"), `${name} must match the verified local build`);
  }
  const registered = new Set();
  const disposable = () => ({ dispose() {} });
  const host = {
    workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: disposable, onDidChangeWorkspaceFolders: disposable },
    window: {
      createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      createStatusBarItem: () => ({ show() {}, dispose() {} }),
      registerWebviewViewProvider: disposable,
    },
    commands: { registerCommand: (name) => { registered.add(name); return disposable(); } },
    StatusBarAlignment: { Right: 2 },
  };
  const module = { exports: {} };
  const bundle = await read("extension/dist/extension.js");
  vm.runInNewContext(bundle, {
    module, exports: module.exports, console, Buffer, process, URL, TextDecoder, TextEncoder,
    __filename: "release/extension.js", __dirname: "release",
    setTimeout: () => 1, clearTimeout() {}, setImmediate,
    require: (name) => {
      if (name === "vscode") return host;
      assert.ok(builtinModules.includes(name) || name.startsWith("node:"), `Unbundled runtime dependency: ${name}`);
      return require(name);
    },
  }, { filename: "packaged-extension.js", timeout: 10000 });
  module.exports.activate({ subscriptions: [] });
  for (const { command } of manifest.contributes.commands) assert.ok(registered.has(command), `Unregistered command: ${command}`);
  console.log(`VSIX PASS: ${manifest.version}, ${names.length} files, bundled activation and ${registered.size} commands`);
  console.log(`SHA256 ${createHash("sha256").update(data).digest("hex")}`);
  console.log(`File: ${path.resolve(file)}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });

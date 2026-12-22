const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("Bundled MCP stdio lifecycle and complete review roundtrip", { timeout: 30000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cc-mcp-protocol-"));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  git("init", "--quiet"); fs.writeFileSync(path.join(root, "source.js"), "export const number = 1;\n"); git("add", "source.js");
  git("-c", "user.name=ReleaseTest", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "fixture");
  fs.writeFileSync(path.join(root, "source.js"), "export const number = 2;\n");
  const child = spawn(process.execPath, [path.resolve(__dirname, "../dist/review-mcp.js"), "--workspace", root], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const responses = new Map(); const waiters = new Map(); let pending = ""; let id = 0; let stderr = "";
  child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8"); child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdout.on("data", (chunk) => {
    pending += chunk;
    let index;
    while ((index = pending.indexOf("\n")) !== -1) {
      const response = JSON.parse(pending.slice(0, index)); pending = pending.slice(index + 1);
      const waiter = waiters.get(response.id); if (waiter) { waiters.delete(response.id); waiter(response); } else responses.set(response.id, response);
    }
  });
  const send = (value) => child.stdin.write(JSON.stringify(value) + "\n");
  async function request(method, params) {
    const current = ++id;
    const response = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiters.delete(current); reject(new Error(`Timeout for ${method}: ${stderr}`)); }, 10000);
      waiters.set(current, (value) => { clearTimeout(timer); resolve(value); });
    });
    send({ jsonrpc: "2.0", id: current, method, params });
    return response;
  }
  try {
    assert.equal((await request("tools/list", {})).error.code, -32002);
    const initialize = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "release-test", version: "1" } });
    assert.equal(initialize.result.serverInfo.version, "0.4.0");
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    const tools = (await request("tools/list", {})).result.tools;
    assert.deepEqual(tools.map((tool) => tool.name), ["prepare_review", "submit_review", "finish_review"]);
    const prepare = await request("tools/call", { name: "prepare_review", arguments: {} });
    const review = JSON.parse(prepare.result.content[0].text);
    assert.equal(review.tasks.length, 3);
    for (const task of review.tasks) {
      const result = await request("tools/call", { name: "submit_review", arguments: { reviewId: review.reviewId, role: task.role, reviewer: "fixture-native-reviewer", status: "completed", findings: [] } });
      assert.equal(result.result.isError, undefined);
    }
    const finish = JSON.parse((await request("tools/call", { name: "finish_review", arguments: { reviewId: review.reviewId } })).result.content[0].text);
    assert.equal(finish.incomplete, false); assert.equal(finish.snapshotFresh, true); assert.match(finish.report, /not run/);
    const malicious = await request("tools/call", { name: "prepare_review", arguments: { files: ["../outside"] } });
    assert.equal(malicious.result.isError, true);
    assert.equal((await request("ping", {})).result.constructor, Object);
    assert.equal((await request("not-a-method", {})).error.code, -32601);
    child.stdin.end();
    const exit = await new Promise((resolve) => child.on("exit", resolve)); assert.equal(exit, 0);
    assert.equal(stderr, "");
  } finally { child.kill(); fs.rmSync(root, { recursive: true, force: true }); }
});

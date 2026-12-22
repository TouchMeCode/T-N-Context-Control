import * as fs from "fs";
import * as path from "path";
import { ReviewMcp, MCP_TOOLS } from "./mcp";

/** Small stdio-only MCP server. No HTTP listener, shell tools or model calls. */
export function startReviewMcp(root: string): void {
  const server = new ReviewMcp(root);
  let initialized = false;
  let ready = false;
  let queued = 0;
  let pending = "";
  let chain: Promise<void> = Promise.resolve();
  const send = (message: unknown) => process.stdout.write(JSON.stringify(message) + "\n");
  const error = (id: unknown, code: number, message: string) => send({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  async function handle(line: string): Promise<void> {
    let request: Record<string, unknown>;
    try { request = JSON.parse(line); } catch { error(null, -32700, "Invalid JSON."); return; }
    if (!request || typeof request !== "object" || Array.isArray(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string" || (request.id !== undefined && typeof request.id !== "string" && typeof request.id !== "number")) { error(null, -32600, "Invalid JSON-RPC request."); return; }
    if (request.id === undefined) {
      if (request.method === "notifications/initialized" && initialized) ready = true;
      return;
    }
    const reply = (result: unknown) => send({ jsonrpc: "2.0", id: request.id, result });
    if (request.method === "ping") { reply({}); return; }
    if (request.method === "initialize") {
      if (initialized) { error(request.id, -32600, "Already initialized."); return; }
      const params = request.params as { protocolVersion?: unknown } | undefined;
      if (!params || typeof params.protocolVersion !== "string") { error(request.id, -32602, "protocolVersion is required."); return; }
      initialized = true;
      const supported = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
      reply({ protocolVersion: supported.includes(params.protocolVersion) ? params.protocolVersion : "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "tn-context-review", version: "0.4.0" }, instructions: "Main chat coordinates native reviewers. This server prepares snapshots and aggregates results; it never spawns an AI or executes project scripts." });
      return;
    }
    if (!ready) { error(request.id, -32002, "Initialize and send notifications/initialized first."); return; }
    if (request.method === "tools/list") { reply({ tools: MCP_TOOLS }); return; }
    if (request.method !== "tools/call") { error(request.id, -32601, "Method not found."); return; }
    const params = request.params as { name?: unknown; arguments?: unknown } | undefined;
    if (!params || typeof params.name !== "string") { error(request.id, -32602, "Tool name is required."); return; }
    try {
      const result = await server.call(params.name, params.arguments ?? {});
      reply({ content: [{ type: "text", text: JSON.stringify(result) }] });
    } catch (err) { reply({ isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : "Review tool failed." }] }); }
  }
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    pending += chunk;
    if (Buffer.byteLength(pending, "utf8") > 256 * 1024) { process.stderr.write("MCP input exceeds 256 KB.\n"); process.exit(1); }
    let newline: number;
    while ((newline = pending.indexOf("\n")) !== -1) {
      const line = pending.slice(0, newline).replace(/\r$/, ""); pending = pending.slice(newline + 1);
      if (!line.trim()) continue;
      if (++queued > 16) { process.stderr.write("Too many queued MCP requests.\n"); process.exit(1); }
      chain = chain.then(() => handle(line)).catch(() => { error(null, -32603, "Internal MCP error."); }).finally(() => { queued -= 1; });
    }
  });
  process.stdin.on("end", () => { void chain.then(() => { if (pending.trim()) error(null, -32700, "Incomplete JSON-RPC line."); }); });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--workspace" || !path.isAbsolute(args[1]) || !fs.statSync(args[1], { throwIfNoEntry: false })?.isDirectory()) {
    process.stderr.write("Usage: node review-mcp.js --workspace <absolute-repository-root>\n");
    process.exitCode = 1;
  } else startReviewMcp(fs.realpathSync(args[1]));
}

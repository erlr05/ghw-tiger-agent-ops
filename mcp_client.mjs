// Minimal MCP (Model Context Protocol) stdio client -> proves the Tiger MCP
// server inside the Tiger CLI works, without any npm dependencies.
//
//   node mcp_client.mjs            # handshake, list tools, call service_list
//   node mcp_client.mjs --query "SELECT count(*) FROM agent_events"
import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const TIGER = path.join(ROOT, "bin", "tiger");
const CONFIG = path.join(ROOT, "config");

const argsIdx = process.argv.indexOf("--query");
const SQL = argsIdx > -1 ? process.argv[argsIdx + 1] : null;
const SERVICE = process.env.TIGER_SERVICE_ID || "af32qyvz4k";

const child = spawn(TIGER, ["--config-dir", CONFIG, "--analytics=false", "mcp", "start"], {
  stdio: ["pipe", "pipe", "pipe"],
});

let nextId = 1;
const pending = new Map();
let buf = "";

child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf("\n")) > -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id != null && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    }
  }
});
child.stderr.setEncoding("utf8");
child.stderr.on("data", (d) => process.stderr.write(`[tiger stderr] ${d}`));

const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error(`${method} timed out`)); }
    }, 60000);
  });

const notify = (method, params) =>
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");

const text = (result) =>
  (result?.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");

try {
  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "ghw-dashboard-demo", version: "1.0.0" },
  });
  console.log(`server   : ${init.serverInfo?.name} v${init.serverInfo?.version}`);
  console.log(`protocol : ${init.protocolVersion}`);
  notify("notifications/initialized", {});

  const { tools } = await rpc("tools/list", {});
  console.log(`tools    : ${tools.length}`);

  const services = await rpc("tools/call", { name: "service_list", arguments: {} });
  console.log("\n--- tools/call: service_list ---");
  console.log(text(services).slice(0, 700));

  if (SQL) {
    console.log("\n--- tools/call: db_query ---");
    const out = await rpc("tools/call", { name: "db_query", arguments: { service_id: SERVICE, query: SQL } });
    console.log(text(out).slice(0, 1500));
  }
  console.log("\nMCP_HANDSHAKE_OK");
} catch (err) {
  console.error("MCP_FAILED:", err.message);
  process.exitCode = 1;
} finally {
  child.stdin.end();
  setTimeout(() => { child.kill("SIGTERM"); process.exit(process.exitCode ?? 0); }, 300);
}

#!/usr/bin/env node
// Node launcher that spawns the Bun server. This allows `npx pi-teammate-ui`
// to work from any Node environment. Bun is required at runtime.

const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const args = process.argv.slice(2);

// --- Help ---
if (args.includes("--help") || args.includes("-h")) {
  console.log(`
pi-teammate-ui — Web UI for pi-teammate agent team visualization

Usage:
  npx pi-teammate-ui [options]

Options:
  -p, --port <number>   Port to listen on (default: 3456)
  -h, --help            Show this help

The UI auto-discovers teams from ~/.pi/pi-teammate/*/team.db and
polls the SQLite database every 2 seconds, pushing changes to
connected browsers via WebSocket.

Requires: Bun (https://bun.sh)
`);
  process.exit(0);
}

// --- Parse port ---
let port = process.env.PORT || "3456";
for (let i = 0; i < args.length; i++) {
  if ((args[i] === "-p" || args[i] === "--port") && args[i + 1]) {
    port = args[i + 1];
    break;
  }
}

// --- Check for Bun ---
function findBun() {
  // Try `bun` in PATH
  const check = spawnSync(process.platform === "win32" ? "where" : "which", ["bun"], { encoding: "utf8" });
  if (check.status === 0 && check.stdout.trim()) {
    return check.stdout.trim().split("\n")[0];
  }
  // Common install locations
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const candidates = [
    path.join(home, ".bun", "bin", "bun"),
    "/usr/local/bin/bun",
    "/opt/homebrew/bin/bun",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const bunPath = findBun();
if (!bunPath) {
  console.error(`
❌ Bun is not installed but is required to run pi-teammate-ui.

Install it with one of:
  • curl -fsSL https://bun.sh/install | bash
  • brew install oven-sh/bun/bun
  • npm install -g bun

Then re-run:  npx pi-teammate-ui
`);
  process.exit(1);
}

// --- Spawn the Bun server ---
const entry = path.resolve(__dirname, "..", "index.ts");
if (!fs.existsSync(entry)) {
  console.error(`❌ Entry file not found: ${entry}`);
  process.exit(1);
}

const child = spawn(bunPath, ["run", entry], {
  stdio: "inherit",
  env: { ...process.env, PORT: port },
});

child.on("exit", (code) => process.exit(code ?? 0));

// Forward signals
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}

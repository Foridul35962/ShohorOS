// Runs a TypeScript seed script with the tsx from server/node_modules (no extra install, works on Linux/macOS/Windows).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const tsx = path.join(root, "server", "node_modules", "tsx", "dist", "cli.mjs");

export function runTs(script, args = []) {
  if (!fs.existsSync(tsx)) {
    if (!fs.existsSync(path.join(root, "server", "src"))) { console.error("testing/ must sit next to the backend folder server/ (the seed reuses its Mongoose models). Unzip into your project root."); process.exit(1); }
    console.error("server/node_modules is missing. Run:  cd server && npm ci   (the seed scripts reuse the backend's own models and dependencies)");
    process.exit(1);
  }
  // the seed scripts import mongoose/bcryptjs/dotenv; they resolve them from the backend's node_modules via a link
  const link = path.join(root, "testing", "node_modules");
  if (!fs.existsSync(link)) fs.symlinkSync(path.join(root, "server", "node_modules"), link, "junction"); // junction: no admin rights on Windows
  const r = spawnSync(process.execPath, [tsx, path.join(root, "testing", "seeds", script), ...args], {
    cwd: path.join(root, "testing"),
    stdio: "inherit",
    env: { ...process.env, TSX_TSCONFIG_PATH: path.join(root, "server", "tsconfig.json") },
  });
  process.exit(r.status ?? 1);
}

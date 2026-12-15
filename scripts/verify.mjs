import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = ["app.js", "forecast-data.js", "locations.js", "municipalities.js", "scripts/verify.mjs"];

function node(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

for (const file of files) node(["--check", file]);
node(["--test", "forecast-data.test.js", "locations.test.js"]);

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = ["src/app.js", "src/forecast-data.js", "src/forecast-cache.js", "src/locations.js", "scripts/assets.mjs", "scripts/build.mjs", "scripts/preview.mjs", "scripts/verify.mjs"];

function node(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

for (const file of files) node(["--check", file]);
node(["--test", "tests/forecast-data.test.js", "tests/forecast-cache.test.js", "tests/locations.test.js", "tests/assets.test.mjs"]);

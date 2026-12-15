import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
export const dist = new URL("dist/", root);
export const assets = new Map([
  ["index.html", "text/html; charset=utf-8"],
  ["src/forecast-cache.js", "text/javascript; charset=utf-8"],
  ["src/app.js", "text/javascript; charset=utf-8"],
  ["src/forecast-data.js", "text/javascript; charset=utf-8"],
  ["src/locations.js", "text/javascript; charset=utf-8"],
  ["src/data/municipalities.json", "application/json; charset=utf-8"],
]);

// Reject unknown or linked entries so Wrangler cannot upload unintended files.
async function checkOutput(dir, prefix = "") {
  let stat;
  try {
    stat = await lstat(dir);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error("Unsafe output directory");
  }
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (
      entry.isDirectory() &&
      [...assets.keys()].some((name) => name.startsWith(`${rel}/`))
    ) {
      await checkOutput(new URL(`${entry.name}/`, dir), `${rel}/`);
    } else if (!entry.isFile() || !assets.has(rel)) {
      throw new Error(
        `Unexpected file in dist; move it before building: ${rel}`,
      );
    }
  }
}

export async function buildAssets(output = dist) {
  await checkOutput(output);
  for (const rel of assets.keys()) {
    const file = new URL(rel, output);
    await mkdir(new URL("./", file), { recursive: true });
    await writeFile(file, await readFile(new URL(rel, root)));
  }
}

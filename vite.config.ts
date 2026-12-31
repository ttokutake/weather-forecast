import { lstat, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Vite empties outDir. Refuse links and unexpected files before it does so.
async function checkOutput(dir: string, prefix = "") {
  const stat = await lstat(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!stat) return;
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error("Unsafe output directory");
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory() && ["assets", "src", "src/data"].includes(name)) {
      await checkOutput(join(dir, entry.name), `${name}/`);
      continue;
    }
    // Also accept files produced by the previous build on the first upgrade.
    if (
      entry.isFile() &&
      (name === "index.html" ||
        name === "_headers" ||
        /^assets\/(index-[\w-]+\.js|municipalities-[\w-]+\.json)$/.test(name) ||
        /^src\/((app|forecast-cache|forecast-data|locations)\.js|data\/municipalities\.json)$/.test(
          name,
        ))
    )
      continue;
    throw new Error(`Unexpected file in dist: ${name}`);
  }
}
export default defineConfig({
  plugins: [
    react(),
    {
      name: "check-weather-output",
      apply: "build",
      generateBundle(_, bundle) {
        const source = Object.keys(bundle)
          .filter((file) =>
            /^assets\/(index-[\w-]{8}\.js|municipalities-[\w-]{8}\.json)$/.test(
              file,
            ),
          )
          .map(
            (file) =>
              `/${file}\n  Cache-Control: public, max-age=31536000, immutable\n`,
          )
          .join("\n");
        this.emitFile({ type: "asset", fileName: "_headers", source });
      },
      async configResolved(config) {
        if (config.build.write)
          await checkOutput(resolve(config.root, config.build.outDir));
      },
    },
  ],
  publicDir: false,
  server: { host: "127.0.0.1", port: 8787, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "html"],
      thresholds: {
        // Browser interactions in TSX are covered by Playwright.
        "src/{forecast-cache,forecast-data,locations}.ts": {
          lines: 80,
          functions: 80,
          branches: 80,
          statements: 80,
        },
      },
    },
  },
});

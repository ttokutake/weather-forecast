import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { test } from "vitest";

test("build ships only the page, application and municipality data and protects unexpected files", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "weather-build-"));
  const compile = () =>
    build({ logLevel: "silent", build: { outDir, emptyOutDir: true } });
  try {
    await compile();
    assert.deepEqual((await readdir(outDir)).sort(), ["assets", "index.html"]);
    const files = (await readdir(join(outDir, "assets"))).sort();
    assert.equal(files.length, 2);
    assert.match(files[0], /^index-[\w-]+\.js$/);
    assert.match(files[1], /^municipalities-[\w-]+\.json$/);
    const html = await readFile(join(outDir, "index.html"), "utf8");
    assert.ok(html.includes(`/assets/${files[0]}`));
    const script = await readFile(join(outDir, "assets", files[0]), "utf8");
    assert.ok(script.includes(`/assets/${files[1]}`));
    assert.deepEqual(
      await readFile(join(outDir, "assets", files[1])),
      await readFile("src/data/municipalities.json"),
    );
    await compile();
    const extra = join(outDir, "unexpected.txt");
    await writeFile(extra, "do not upload");
    await assert.rejects(compile(), /Unexpected file in dist/);
    assert.equal(await readFile(extra, "utf8"), "do not upload");
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}, 15000);

import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { assets, buildAssets } from "../scripts/assets.mjs";

test("static build includes only browser assets, not the repository", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "weather-build-"));
  try {
    const output = pathToFileURL(tmp + sep);
    await buildAssets(output);
    const actual = (
      await readdir(output, { recursive: true, withFileTypes: true })
    )
      .filter((entry) => entry.isFile())
      .map((entry) =>
        join(entry.parentPath, entry.name)
          .slice(tmp.length + 1)
          .replaceAll(sep, "/"),
      );
    assert.deepEqual(actual.sort(), [...assets.keys()].sort());
    const html = await readFile(new URL("index.html", output), "utf8");
    for (const [, script] of html.matchAll(/<script src="([^"]+)"/g)) {
      assert.ok(assets.has(script), script);
    }
    const data = JSON.parse(
      await readFile(new URL("src/data/municipalities.json", output), "utf8"),
    );
    assert.equal(data.find((row) => row[0] === "40231")[1], "福岡県");
    await buildAssets(output);
    await writeFile(new URL("unexpected.txt", output), "do not upload");
    await assert.rejects(buildAssets(output), /Unexpected file in dist/);
  } finally {
    await rm(tmp, { recursive: true });
  }
});

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "vitest";

const require = createRequire(import.meta.url);
const {
  LEGACY_PLACES,
  loadPlaces,
  findPlaces,
} = require("../src/locations.js");
const data = require("../src/data/municipalities.json");
const byId = new Map(data.map((row) => [row[0], row]));
test("all 47 prefectures, unique five-digit codes", () => {
  assert.equal(new Set(data.map((row) => row[0].slice(0, 2))).size, 47);
  assert.equal(byId.size, data.length);
  assert.ok(data.length >= 1800);
  assert.ok(
    data.every(
      ([id, , , , lat, lon]) =>
        /^\d{5}$/.test(id) && Number.isFinite(lat) && Number.isFinite(lon),
    ),
  );
});
test("Tokyo and Hiroshima Fuchu remain distinct, with kana and combined queries", () => {
  const ids = (s) => findPlaces(data, s).rows.map((r) => r[0]);
  assert.ok(ids("府中市").includes("13206") && ids("府中市").includes("34208"));
  assert.ok(
    ids("広島県 府中市").includes("34208") &&
      !ids("広島県 府中市").includes("13206"),
  );
  assert.ok(ids("ふちゅうし").includes("13206"));
  assert.ok(ids("東京都府中市").includes("13206"));
});
test("islands and reorganized wards do not resolve to mismatched town halls", () => {
  assert.ok(
    byId.get("47381")[5] < 124 && byId.get("47381")[6].includes("西表"),
  );
  assert.ok(
    byId.has("22138") &&
      byId.has("22139") &&
      byId.has("22140") &&
      !byId.has("22131"),
  );
});
test("old favourites migrate and the new IDs remain stable", () => {
  const mem = { getItem: (k) => (k.endsWith("v1") ? "[2,1]" : null) };
  assert.deepEqual(loadPlaces(mem, byId), ["34208", "13104"]);
  assert.deepEqual(
    loadPlaces({ getItem: () => null }, byId),
    LEGACY_PLACES.slice(0, 2),
  );
  assert.deepEqual(
    loadPlaces(
      { getItem: (k) => (k.endsWith("v2") ? '["01100","34208"]' : "[2,1]") },
      byId,
    ),
    ["01100", "34208"],
  );
});
test("missing and blank searches stay empty; broad queries cap DOM size", () => {
  assert.equal(findPlaces(data, "").total, 0);
  assert.equal(findPlaces(data, "not-a-place!").total, 0);
  const wide = findPlaces(data, "市");
  assert.ok(wide.total > 20);
  assert.equal(wide.rows.length, 20);
});
test("prefecture labels are consistent and Nakagawa is found without spaces", () => {
  const labels = new Map();
  for (const [id, prefecture] of data) {
    const code = id.slice(0, 2);
    if (labels.has(code)) assert.equal(prefecture, labels.get(code));
    else labels.set(code, prefecture);
  }
  assert.deepEqual(
    findPlaces(data, "福岡県那珂川市").rows.map((row) => row[0]),
    ["40231"],
  );
});

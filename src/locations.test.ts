import assert from "node:assert/strict";
import { test } from "vitest";
import raw from "./data/municipalities.json";
import type { Municipality } from "./locations";
import {
  findPlaces,
  LEGACY_KEYS,
  LEGACY_PLACES,
  loadPlaces,
  savePlaces,
} from "./locations";

const data = raw as Municipality[];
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
  const ids = (s: string) => findPlaces(data, s).rows.map((r) => r[0]);
  assert.ok(ids("府中市").includes("13206") && ids("府中市").includes("34208"));
  assert.ok(
    ids("広島県 府中市").includes("34208") &&
      !ids("広島県 府中市").includes("13206"),
  );
  assert.ok(ids("ふちゅうし").includes("13206"));
  assert.ok(ids("東京都府中市").includes("13206"));
});
test("islands and reorganized wards do not resolve to mismatched town halls", () => {
  const island = byId.get("47381");
  assert.ok(island && island[5] < 124 && island[6]?.includes("西表"));
  assert.ok(
    byId.has("22138") &&
      byId.has("22139") &&
      byId.has("22140") &&
      !byId.has("22131"),
  );
});
const key = "weather-forecast.v2";
function device(values: Record<string, string>) {
  const writes: string[] = [];
  const storage = () => ({
    getItem: (k: string) => values[k] ?? null,
    setItem(k: string, v: string) {
      writes.push(k);
      values[k] = v;
    },
  });
  return { load: () => loadPlaces(storage, byId), writes, values };
}
test("migrates valid codes ahead of legacy indices, then leaves current settings alone", () => {
  const old = {
    [LEGACY_KEYS.v2]: '["01100","34208"]',
    [LEGACY_KEYS.v1]: "[2,1]",
  };
  const d = device({ ...old });
  assert.deepEqual(d.load(), ["01100", "34208"]);
  assert.deepEqual(d.values, { ...old, [key]: old[LEGACY_KEYS.v2] });
  d.values[key] = '["13104","01100"]';
  assert.deepEqual(d.load(), ["13104", "01100"]);
  assert.deepEqual(d.writes, [key]);
});
test("falls back to valid indices if both code pairs are corrupt", () => {
  const old = {
    [LEGACY_KEYS.v2]: '["13206","99999"]',
    [LEGACY_KEYS.v1]: "[2,0]",
  };
  const d = device({ ...old, [key]: "{" });
  assert.deepEqual(d.load(), ["34208", "13206"]);
  assert.deepEqual(d.values, { ...old, [key]: '["34208","13206"]' });
});
test("does not persist defaults over absent, corrupt or unreadable settings", () => {
  const defaults = LEGACY_PLACES.slice(0, 2);
  for (const raw of [
    null,
    "{",
    "null",
    "[]",
    "[1]",
    "[1,2,0]",
    '[1,"2"]',
    "[1,-1]",
    "[3,2]",
    "[1.5,2]",
  ]) {
    const d = device(
      raw ? { [key]: raw, [LEGACY_KEYS.v2]: raw, [LEGACY_KEYS.v1]: raw } : {},
    );
    assert.deepEqual(d.load(), defaults);
    assert.deepEqual(d.writes, []);
  }
  const blocked = () => {
    throw new Error("disabled");
  };
  assert.deepEqual(loadPlaces(blocked, byId), defaults);
  assert.equal(savePlaces(blocked, defaults), false);
});
test("retains migrated settings in memory when persistence fails", () => {
  const storage = () => ({
    getItem: (k: string) => (k === LEGACY_KEYS.v1 ? "[2,1]" : null),
    setItem: () => {
      throw new Error("quota");
    },
  });
  assert.deepEqual(loadPlaces(storage, byId), ["34208", "13104"]);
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

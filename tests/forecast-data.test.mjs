import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "vitest";

const require = createRequire(import.meta.url);
const { decodeForecast } = require("../src/forecast-data.js");
const day = "2026-12-31",
  next = "2027-01-01";
function sample() {
  const time = [
    ...Array.from(
      { length: 24 },
      (_, i) => `${day}T${String(i).padStart(2, "0")}:00`,
    ),
    `${next}T00:00`,
  ];
  return {
    hourly: {
      time,
      precipitation: time.map((_, i) => i),
      weather_code: time.map((_, i) => i + 100),
    },
    daily: {
      time: [day],
      temperature_2m_max: [14],
      temperature_2m_min: [2],
      uv_index_max: [3.1],
    },
  };
}
test("amounts use the next hour and include the year boundary", () => {
  const out = decodeForecast(sample(), day, next);
  assert.equal(out.mm.length, 24);
  assert.equal(out.mm[0], 1);
  assert.equal(out.mm[15], 16);
  assert.equal(out.mm[23], 24);
});
test("weather codes use the start hour, not precipitation's end hour", () => {
  const out = decodeForecast(sample(), day, next);
  assert.equal(out.codes[0], 100);
  assert.equal(out.codes[23], 123);
});
test("zero is distinct from missing and invalid values", () => {
  const data = sample();
  data.hourly.precipitation[1] = 0;
  data.hourly.precipitation[2] = null;
  data.hourly.precipitation[3] = "3";
  data.daily.uv_index_max[0] = 0;
  const out = decodeForecast(data, day, next);
  assert.deepEqual(out.mm.slice(0, 3), [0, null, null]);
  assert.equal(out.uv, 0);
  assert.equal(out.max, 14);
  assert.equal(out.min, 2);
});
test("rejects an invalid or stale API response", () => {
  assert.throws(() => decodeForecast({}, day, next));
  assert.throws(() => decodeForecast(sample(), next, "2027-01-02"));
});

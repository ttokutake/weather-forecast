import assert from "node:assert/strict";
import { test } from "vitest";

import { createForecastLoader, forecastDay } from "./forecast-cache";
import { decodeForecast } from "./forecast-data";

const start = Date.parse("2026-12-15T14:55:00Z");
const day = "2026-12-15",
  next = "2026-12-16",
  later = "2026-12-17";
const placeA = "https://api.open-meteo.com/v1/forecast?latitude=35";
const placeB = "https://api.open-meteo.com/v1/forecast?latitude=36";

function fixture() {
  const map = new Map([["weather-forecast.v2", "saved places"]]);
  let requests = 0;
  let now = start;
  let fail = "";
  let denied = false;
  let readDenied = false;
  let beforeReturn = () => {};
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem(key: string, value: string) {
      if (denied) throw new Error("Write denied");
      map.set(key, value);
    },
  };
  function loader() {
    return createForecastLoader({
      getStorage() {
        if (readDenied) throw new Error("Read denied");
        return storage;
      },
      clock: () => now,
      decode: decodeForecast,
      request: async () => {
        requests++;
        const requestDay = forecastDay(now);
        beforeReturn();
        return {
          ok: fail !== "HTTP",
          json: async () =>
            fail === "payload"
              ? {}
              : {
                  hourly: {
                    time: [`${requestDay}T00:00`],
                    precipitation: [0],
                    weather_code: [3],
                  },
                  daily: { time: [requestDay], temperature_2m_max: [requests] },
                },
        };
      },
    });
  }
  return {
    map,
    loader,
    requests: () => requests,
    advance: (ms: number) => {
      now += ms;
    },
    fail: (value: string) => {
      fail = value;
    },
    deny: () => {
      denied = true;
    },
    denyRead: () => {
      readDenied = true;
    },
    duringRequest: (fn: () => void) => {
      beforeReturn = fn;
    },
  };
}

test("reload reuses validated data under ten minutes, not at the ten-minute boundary", async () => {
  const f = fixture();
  // Use an earlier time so this case does not cross JST midnight.
  f.advance(-3600000);
  const first = await f.loader()(placeA, day, next);
  f.advance(599999);
  assert.deepEqual(await f.loader()(placeA, day, next), first);
  assert.equal(f.requests(), 1);
  f.advance(1);
  assert.equal((await f.loader()(placeA, day, next)).forecast.max, 2);
  assert.equal(f.requests(), 2);
});

test("memory reuse requires an age in [0, 10 minutes), even without storage", async () => {
  const f = fixture();
  f.deny();
  f.advance(-3600000);
  const load = f.loader();
  const first = await load(placeA, day, next);
  f.advance(599999);
  assert.deepEqual(await load(placeA, day, next), first);
  f.advance(1);
  assert.equal((await load(placeA, day, next)).forecast.max, 2);
  f.advance(-1);
  assert.equal((await load(placeA, day, next)).forecast.max, 3);
});

test("different locations are cached separately and favourite data is untouched", async () => {
  const f = fixture();
  const load = f.loader();
  assert.equal((await load(placeA, day, next)).forecast.max, 1);
  assert.equal((await load(placeB, day, next)).forecast.max, 2);
  assert.equal((await load(placeA, day, next)).forecast.max, 1);
  assert.equal(f.map.get("weather-forecast.v2"), "saved places");
});

test("the three forecast dates advance together at JST midnight on leap day", () => {
  const midnight = Date.parse("2028-02-29T00:00:00+09:00");
  const dates = (at: number) =>
    [0, 1, 2].map((offset) => forecastDay(at, offset));
  assert.deepEqual(dates(midnight - 1), [
    "2028-02-28",
    "2028-02-29",
    "2028-03-01",
  ]);
  assert.deepEqual(dates(midnight), ["2028-02-29", "2028-03-01", "2028-03-02"]);
});

test("crossing JST midnight ignores an otherwise fresh response", async () => {
  const f = fixture();
  const first = await f.loader()(placeA, day, next);
  f.advance(5 * 60000);
  const second = await f.loader()(placeA, next, later);
  assert.equal(second.forecast.max, 2);
  assert.equal(forecastDay(first.retrievedAt), day);
  assert.equal(forecastDay(second.retrievedAt), next);
});

test("a request spanning JST midnight is not written to the cache", async () => {
  const f = fixture();
  f.duringRequest(() => f.advance(5 * 60000));
  await f.loader()(placeA, day, next);
  assert.equal(f.map.size, 1);
});

test("HTTP failures and invalid payloads are not cached", async () => {
  const f = fixture();
  const load = f.loader();
  for (const fail of ["HTTP", "payload"]) {
    f.fail(fail);
    await assert.rejects(load(placeA, day, next));
  }
  assert.equal(f.map.size, 1);
  f.fail("");
  assert.equal((await load(placeA, day, next)).forecast.max, 3);
});

test("corrupt JSON, invalid cached data and denied storage fall back to HTTP", async () => {
  const f = fixture();
  const cache = "weather-forecast.responses.v1";
  f.map.set(cache, "{");
  assert.equal((await f.loader()(placeA, day, next)).forecast.max, 1);
  const entries = JSON.parse(f.map.get(cache) ?? "null");
  entries[0].data = {};
  f.map.set(cache, JSON.stringify(entries));
  f.deny();
  assert.equal((await f.loader()(placeA, day, next)).forecast.max, 2);
  f.denyRead();
  assert.equal((await f.loader()(placeA, day, next)).forecast.max, 3);
});

test("at most eight forecasts are stored, and future timestamps are ignored", async () => {
  const f = fixture();
  const cache = "weather-forecast.responses.v1";
  for (let i = 0; i < 9; i++) await f.loader()(placeA + i, day, next);
  const entries = JSON.parse(f.map.get(cache) ?? "null");
  assert.equal(entries.length, 8);
  entries[0].at++;
  f.map.set(cache, JSON.stringify(entries));
  assert.equal((await f.loader()(`${placeA}8`, day, next)).forecast.max, 10);
});

test("today and tomorrow share a pending request and its result without storage", async () => {
  let count = 0;
  const load = createForecastLoader({
    clock: () => start,
    getStorage: () => {
      throw new Error("Storage disabled");
    },
    decode: decodeForecast,
    request: async () => {
      count++;
      return {
        ok: true,
        json: async () => ({
          daily: { time: [day, next], temperature_2m_max: [25, 18] },
          hourly: {
            time: [`${day}T00:00`, `${next}T00:00`, `${later}T00:00`],
            weather_code: [0, 3, 1],
            precipitation: [0, 2, 7],
          },
        }),
      };
    },
  });
  const [today, tomorrow] = await Promise.all([
    load(placeA, day, next),
    load(placeA, day, next, { day: next, next: later }),
  ]);
  assert.equal(today.forecast.mm[23], 2);
  assert.equal(tomorrow.forecast.mm[23], 7);
  assert.equal(tomorrow.forecast.max, 18);
  assert.deepEqual(await load(placeA, day, next), today);
  assert.equal(count, 1);
});

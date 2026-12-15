import type { decodeForecast } from "./forecast-data";

type Entry = { id: string; at: number; data: unknown };
type LoaderOptions = {
  getStorage: () => Pick<Storage, "getItem" | "setItem">;
  request: (
    url: string,
  ) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
  decode: typeof decodeForecast;
  clock?: () => number;
};
const FORECAST_CACHE_KEY = "weather-forecast.responses.v1";
const FORECAST_CACHE_TTL = 10 * 60 * 1000;
const FORECAST_CACHE_LIMIT = 8;

export function forecastDay(now: number, offset = 0) {
  return new Date(now + (9 + offset * 24) * 3600000).toISOString().slice(0, 10);
}

export function createForecastLoader({
  getStorage,
  request,
  decode,
  clock = Date.now,
}: LoaderOptions) {
  function readStorage(now: number): Entry[] {
    try {
      const entries = JSON.parse(
        getStorage().getItem(FORECAST_CACHE_KEY) ?? "null",
      );
      if (!Array.isArray(entries)) return [];
      return entries
        .filter((entry) => {
          return (
            typeof entry?.id === "string" &&
            Number.isFinite(entry.at) &&
            entry.at <= now &&
            now - entry.at < FORECAST_CACHE_TTL
          );
        })
        .slice(0, FORECAST_CACHE_LIMIT);
    } catch {
      return [];
    }
  }

  return async function loadForecast(url: string, day: string, next: string) {
    const id = JSON.stringify([url, day, next]);
    const now = clock();
    if (forecastDay(now) === day) {
      const entry = readStorage(now).find((entry) => entry.id === id);
      if (entry) {
        try {
          const forecast = decode(entry.data, day, next);
          return { forecast, retrievedAt: entry.at };
        } catch {
          // A broken local copy should not prevent a new request.
        }
      }
    }

    const response = await request(url);
    if (!response.ok) throw new Error("Forecast request failed");
    const data = await response.json();
    const forecast = decode(data, day, next);
    const retrievedAt = clock();
    if (forecastDay(retrievedAt) === day) {
      try {
        const others = readStorage(retrievedAt).filter(
          (entry) => entry.id !== id,
        );
        const latest = [{ id, at: retrievedAt, data }, ...others].slice(
          0,
          FORECAST_CACHE_LIMIT,
        );
        getStorage().setItem(FORECAST_CACHE_KEY, JSON.stringify(latest));
      } catch {
        // Storage is optional; live forecasts still work when it is unavailable.
      }
    }
    return { forecast, retrievedAt };
  };
}

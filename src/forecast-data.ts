export type Forecast = ReturnType<typeof decodeForecast>;
export function decodeForecast(data: unknown, day: string, next: string) {
  if (
    !data ||
    typeof data !== "object" ||
    !("hourly" in data) ||
    !("daily" in data)
  )
    throw new Error("Invalid forecast");
  const h = data.hourly as Record<string, unknown>;
  const d = data.daily as Record<string, unknown>;
  if (
    !Array.isArray(h?.time) ||
    !Array.isArray(h.precipitation) ||
    !Array.isArray(h.weather_code) ||
    !Array.isArray(d?.time)
  )
    throw new Error("Invalid forecast");
  const j = d.time.indexOf(day);
  if (j < 0 || !h.time.includes(`${day}T00:00`))
    throw new Error("Forecast date missing");
  const byTime = new Map(h.time.map((t, i) => [t, i]));
  const read = (xs: unknown, i: number | undefined) => {
    const value: unknown = Array.isArray(xs) && i !== undefined ? xs[i] : null;
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const clock = (n: number) => `${day}T${String(n).padStart(2, "0")}:00`;
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return {
    max: read(d.temperature_2m_max, j),
    min: read(d.temperature_2m_min, j),
    uv: read(d.uv_index_max, j),
    codes: [
      ...hours.map((i) => read(h.weather_code, byTime.get(clock(i)))),
      read(h.weather_code, byTime.get(`${next}T00:00`)),
    ],
    mm: hours.map((i) =>
      read(
        h.precipitation,
        byTime.get(i === 23 ? `${next}T00:00` : clock(i + 1)),
      ),
    ),
  };
}

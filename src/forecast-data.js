function decodeForecast({ hourly: h, daily: d }, day, next) {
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
  const read = (xs, i) => (Number.isFinite(xs?.[i]) ? xs[i] : null);
  const clock = (n) => `${day}T${String(n).padStart(2, "0")}:00`;
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return {
    max: read(d.temperature_2m_max, j),
    min: read(d.temperature_2m_min, j),
    uv: read(d.uv_index_max, j),
    codes: hours.map((i) => read(h.weather_code, byTime.get(clock(i)))),
    mm: hours.map((i) =>
      read(
        h.precipitation,
        byTime.get(i === 23 ? `${next}T00:00` : clock(i + 1)),
      ),
    ),
  };
}
if (typeof module !== "undefined") module.exports = { decodeForecast };

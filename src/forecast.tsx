import { useLayoutEffect, useRef, useState } from "react";
import { createForecastLoader, forecastDay } from "./forecast-cache";
import { decodeForecast, type Forecast } from "./forecast-data";
import type { Municipality } from "./locations";
import { period } from "./period";
import { placeLabel } from "./place-picker";
import { WeatherIcon } from "./weather-icon";

const loadForecast = createForecastLoader({
  getStorage: () => window.localStorage,
  request: (url) => fetch(url, { signal: AbortSignal.timeout(12000) }),
  decode: decodeForecast,
});

function uvLevel(uv: number) {
  if (uv < 3) return "弱";
  if (uv < 6) return "中";
  if (uv < 8) return "強";
  if (uv < 11) return "超強";
  return "最強";
}

function Summary({
  forecast,
  current,
}: {
  forecast: Forecast;
  current?: number;
}) {
  const { max, min, uv, codes } = forecast;
  return (
    <div id="forecast">
      <div className="grid" id="periods">
        {[0, 6, 12, 18].map((start) => {
          const summary = period(codes.slice(start, start + 7));
          const [before, after] = summary.label.split("雷雨");
          return (
            <div
              key={start}
              aria-current={
                current !== undefined && current >= start && current < start + 6
                  ? "time"
                  : undefined
              }
            >
              <small>{`${start}–${start + 6}時`}</small>
              <WeatherIcon summary={summary} />
              <b>
                {before}
                {after !== undefined && <span>雷雨</span>}
                {after}
              </b>
              {summary.partial && <small>一部欠測</small>}
            </div>
          );
        })}
      </div>
      <div className="stats">
        <div>
          最高<b id="high">{max === null ? "欠測" : `${max}°C`}</b>
        </div>
        <div>
          最低<b id="low">{min === null ? "欠測" : `${min}°C`}</b>
        </div>
        <div>
          最大UV<b id="uv">{uv === null ? "欠測" : `${uvLevel(uv)} ${uv}`}</b>
        </div>
      </div>
    </div>
  );
}

function Rain({
  mm,
  selected,
  onSelect,
}: {
  mm: Forecast["mm"];
  selected?: number;
  onSelect: (hour: number) => void;
}) {
  const cap = Math.max(5, Math.ceil(Math.max(...mm.filter((n) => n !== null))));
  const bars = mm.map((n, h) => ({
    amount: n,
    hour: h,
    label: `${h}–${h + 1}時　${n === null ? "欠測" : `${n} mm`}`,
  }));
  return (
    <section id="rain">
      <div className="row">
        <h2>1時間ごとの降水量</h2>
        <small id="scale">上限 {cap} mm</small>
      </div>
      <div id="bars">
        {bars.map(({ amount, hour, label }) => (
          <button
            type="button"
            key={hour}
            aria-label={label}
            aria-pressed={hour === selected}
            onClick={() => onSelect(hour)}
          >
            {amount === null ? (
              <span>×</span>
            ) : (
              amount > 0 && <i style={{ height: `${(amount / cap) * 100}%` }} />
            )}
          </button>
        ))}
      </div>
      <div className="row sub">
        {[0, 6, 12, 18, 24].map((h) => (
          <span key={h}>{`${h}時`}</span>
        ))}
      </div>
      <p id="read" aria-live="polite">
        {selected !== undefined && bars[selected].label}
      </p>
      <small>時間を選択（空欄は0 mm、×は欠測）</small>
    </section>
  );
}

type Result = Awaited<ReturnType<typeof loadForecast>>;
export function ForecastPage({
  view,
  now,
  refresh,
  syncClock,
}: {
  view: { row: Municipality | undefined };
  now: number;
  refresh: () => void;
  syncClock: () => void;
}) {
  const { row } = view;
  const [offset, setOffset] = useState(0);
  const [hours, setHours] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Result | "error">();
  const heading = useRef<HTMLHeadingElement>(null);
  const wasSearching = useRef(!row);
  const day = forecastDay(now);
  const tomorrow = forecastDay(now, 1);
  const target = forecastDay(now, offset);
  const next = forecastDay(now, offset + 1);
  const current =
    offset === 0 ? new Date(now + 9 * 3600000).getUTCHours() : undefined;

  useLayoutEffect(() => {
    if (wasSearching.current && row) heading.current?.focus();
    wasSearching.current = !row;
  }, [row]);

  useLayoutEffect(() => {
    const { row } = view;
    if (!row) return;
    let active = true;
    setResult(undefined);
    const params = new URLSearchParams({
      latitude: String(row[4]),
      longitude: String(row[5]),
      timezone: "Asia/Tokyo",
      forecast_days: "3",
      hourly: "precipitation,weather_code",
      daily: "temperature_2m_max,temperature_2m_min,uv_index_max",
    });
    loadForecast(
      `https://api.open-meteo.com/v1/forecast?${params}`,
      day,
      tomorrow,
      { day: target, next },
    ).then(
      (data) => {
        if (!active) return;
        if (forecastDay(Date.now()) === day) setResult(data);
        syncClock();
      },
      () => {
        if (active) setResult("error");
      },
    );
    return () => {
      active = false;
    };
  }, [view, day, tomorrow, target, next, syncClock]);

  if (!row) return null;
  const id = `${row[0]}:${target}`;
  const date = new Date(target);
  const forecast = result && result !== "error" ? result.forecast : undefined;
  const status =
    result === "error" ? (
      "予報を取得できませんでした。"
    ) : result ? (
      `Open-Meteo の予報 ｜ ${new Date(result.retrievedAt).toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" })} 取得`
    ) : (
      <>
        <span className="forecast-spinner" aria-hidden="true" />
        <span className="sr-only">予報を取得中…</span>
      </>
    );
  return (
    <div id="forecast-page">
      <p id="status" role="status">
        {status}
      </p>
      {result === "error" && (
        <button id="retry" type="button" onClick={refresh}>
          再試行
        </button>
      )}
      <section className="hero">
        <div className="day-row">
          <fieldset className="days" aria-label="予報日">
            <button
              type="button"
              id="today"
              aria-pressed={offset === 0}
              onClick={() => setOffset(0)}
            >
              今日
            </button>
            <button
              type="button"
              id="tomorrow"
              aria-pressed={offset === 1}
              onClick={() => setOffset(1)}
            >
              明日
            </button>
          </fieldset>
          <small id="date" aria-live="polite">
            {date.getUTCMonth() + 1}月{date.getUTCDate()}日（
            {"日月火水木金土"[date.getUTCDay()]}）
          </small>
        </div>
        <h1 id="place" tabIndex={-1} ref={heading}>
          {placeLabel(row)}
        </h1>
        <p id="point-label" className="sub">
          {row[6]}
        </p>
        {forecast && <Summary forecast={forecast} current={current} />}
      </section>
      {forecast && (
        <Rain
          mm={forecast.mm}
          selected={hours[id] ?? current}
          onSelect={(hour) => setHours({ ...hours, [id]: hour })}
        />
      )}
      <footer>
        市区町村の代表座標を <a href="https://open-meteo.com/">Open-Meteo</a>{" "}
        に送信
        <br />
        予報データ：
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        （天気を4区分に集計）
        <br />
        地点データ：
        <a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P05-v3_0.html">
          国土交通省「国土数値情報（市町村役場等及び公的集会施設）」
        </a>
        を加工
      </footer>
    </div>
  );
}

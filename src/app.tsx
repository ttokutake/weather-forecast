import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import municipalitiesUrl from "./data/municipalities.json?url";
import { ForecastPage } from "./forecast";
import { forecastDay } from "./forecast-cache";
import {
  LEGACY_PLACES,
  loadPlaces,
  type Municipality,
  savePlaces,
} from "./locations";
import { PlaceSearch, Settings } from "./place-picker";

const deviceStorage = () => window.localStorage;

function resolveView(
  hash: string,
  places: Map<string, Municipality>,
  prefs: string[],
) {
  const searching = hash === "#destination";
  const match = /^#destination-(\d+)$/.exec(hash);
  const destination =
    match &&
    (match[1].length === 5 ? match[1] : LEGACY_PLACES[Number(match[1])]);
  const selected = destination && places.get(destination);
  const office = hash === "#work";
  const row = selected || places.get(prefs[office ? 1 : 0]);
  return {
    prefs,
    searching,
    selected,
    office,
    row: searching ? undefined : row,
  };
}

function currentHour() {
  const now = Date.now();
  return now - (now % 3600000);
}

function App({
  rows,
  places,
  initial,
}: {
  rows: Municipality[];
  places: Map<string, Municipality>;
  initial: string[];
}) {
  const [now, setNow] = useState(currentHour);
  const syncClock = useCallback(() => setNow(currentHour()), []);
  const [view, setView] = useState(() =>
    resolveView(location.hash, places, initial),
  );
  const { prefs, searching, selected, office } = view;

  const refresh = useCallback(() => {
    syncClock();
    setView(resolveView(location.hash, places, prefs));
  }, [places, prefs, syncClock]);

  useEffect(() => {
    window.addEventListener("hashchange", refresh);
    return () => window.removeEventListener("hashchange", refresh);
  }, [refresh]);

  useEffect(() => {
    if (searching) return;
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      syncClock();
      timer = window.setTimeout(tick, 3600000 - (Date.now() % 3600000));
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, [searching, syncClock]);

  function choose(value: string) {
    if (location.hash === value) refresh();
    else location.hash = value;
  }

  return (
    <>
      <Settings
        rows={rows}
        places={places}
        prefs={prefs}
        onSave={(ids) => {
          syncClock();
          setView(resolveView(location.hash, places, ids));
          return savePlaces(deviceStorage, ids);
        }}
      />
      <nav aria-label="地点表示">
        <button
          id="home"
          type="button"
          aria-pressed={!office && !searching && !selected}
          onClick={() => choose("")}
        >
          自宅
        </button>
        <button
          id="work-tab"
          type="button"
          aria-pressed={office}
          onClick={() => choose("#work")}
        >
          職場
        </button>
        <button
          id="search"
          type="button"
          aria-pressed={searching || !!selected}
          onClick={() => {
            location.hash = "destination";
          }}
        >
          行き先検索
        </button>
      </nav>
      <div id="destination-page" hidden={!searching}>
        <section aria-labelledby="destination-title">
          <div className="row">
            <h1 id="destination-title">行き先検索</h1>
          </div>
          <PlaceSearch
            rows={rows}
            active={searching}
            onSelect={(id) => {
              location.hash = `destination-${id}`;
            }}
          />
          <small>候補は全国の自治体の代表点です。一部未収録。</small>
        </section>
      </div>
      <ForecastPage
        key={forecastDay(now)}
        view={view}
        now={now}
        refresh={refresh}
        syncClock={syncClock}
      />
    </>
  );
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Tab")
    document.documentElement.setAttribute("data-keyboard-focus", "");
});
document.addEventListener(
  "pointerdown",
  () => {
    document.documentElement.removeAttribute("data-keyboard-focus");
  },
  true,
);

async function start() {
  const container = document.getElementById("app");
  if (!container) return;
  const root = createRoot(container);
  try {
    const response = await fetch(municipalitiesUrl);
    if (!response.ok) throw new Error("Municipality request failed");
    const rows: Municipality[] = await response.json();
    const places = new Map(rows.map((row) => [row[0], row]));
    root.render(
      <App
        rows={rows}
        places={places}
        initial={loadPlaces(deviceStorage, places)}
      />,
    );
  } catch {
    root.render(
      <p id="status" role="status">
        地点データを読み込めませんでした。ページを再読み込みしてください。
      </p>,
    );
  }
}
void start();

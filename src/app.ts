import municipalitiesUrl from "./data/municipalities.json?url";
import { createForecastLoader, forecastDay } from "./forecast-cache";
import { decodeForecast, type Forecast } from "./forecast-data";
import {
  findPlaces,
  LEGACY_PLACES,
  loadPlaces,
  type Municipality,
} from "./locations";
import { period } from "./period";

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
function $(id: "query" | "settings-query"): HTMLInputElement;
function $(id: "location-settings"): HTMLDialogElement;
function $(id: "map"): HTMLAnchorElement;
function $(id: string): HTMLElement;
function $(id: string) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: ${id}`);
  return el;
}
const loadForecast = createForecastLoader({
  getStorage: () => window.localStorage,
  request: (url) => fetch(url, { signal: AbortSignal.timeout(12000) }),
  decode: decodeForecast,
});
function start(MUNICIPALITIES: Municipality[]) {
  const places = new Map(MUNICIPALITIES.map((row) => [row[0], row]));
  function place(id: string) {
    const row = places.get(id);
    if (!row) throw new Error("Unknown municipality");
    return row;
  }
  const key = "sorabiyori.v2";
  const deviceStorage = {
    getItem: (key: string) => window.localStorage.getItem(key),
  };
  let prefs = loadPlaces(deviceStorage, places),
    slot = 0,
    dest = prefs[0],
    version = 0;
  function pressed(el: HTMLElement, value: boolean) {
    el.setAttribute("aria-pressed", String(value));
  }
  const placeLabel = (row: Municipality) => `${row[1]} ${row[2]}`;
  let previousRoute = "";
  let locationDraft = [...prefs],
    editingSlot = 0;
  function renderMatches(
    input: HTMLInputElement,
    list: HTMLElement,
    note: HTMLElement,
    select: (id: string) => void,
  ) {
    const { rows, total } = findPlaces(MUNICIPALITIES, input.value);
    list.replaceChildren();
    for (const row of rows) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = placeLabel(row);
      b.onclick = () => select(row[0]);
      list.append(b);
    }
    note.textContent = !input.value.trim()
      ? "市区町村名を入力してください。"
      : !total
        ? "候補がありません。都道府県名や別の表記もお試しください。"
        : total > rows.length
          ? total +
            "件のうち" +
            rows.length +
            "件を表示。名前を追加して絞り込めます。"
          : `${total}件`;
  }
  function route() {
    const view = location.hash;
    const search = view === "#destination";
    $("destination-page").hidden = !search;
    $("forecast-page").hidden = search;
    if (search) {
      if (previousRoute !== view) {
        filter();
        $("query").focus();
      }
    } else {
      const match = /^#destination-(\d+)$/.exec(view);
      const id =
        match &&
        (match[1].length === 5 ? match[1] : LEGACY_PLACES[Number(match[1])]);
      if (id && places.has(id)) {
        dest = id;
        slot = 2;
      } else slot = view === "#work" ? 1 : 0;
      refresh();
      if (previousRoute === "#destination") $("place").focus();
    }
    const activeTab = search ? 2 : slot;
    ["home", "work-tab", "search"].forEach((id, k) => {
      pressed($(id), activeTab === k);
    });
    previousRoute = view;
  }
  function filter() {
    renderMatches($("query"), $("list"), $("search-status"), (id) => {
      location.hash = `destination-${id}`;
    });
  }
  $("query").oninput = filter;
  $("search").onclick = () => {
    location.hash = "destination";
  };
  window.addEventListener("hashchange", route);
  function choose(i: 0 | 1) {
    const hash = i === 1 ? "#work" : "";
    if (location.hash === hash) route();
    else location.hash = hash;
  }
  $("home").onclick = () => choose(0);
  $("work-tab").onclick = () => choose(1);
  const settings = $("location-settings");
  function showDraft() {
    $("usual-name").textContent = placeLabel(place(locationDraft[0]));
    $("office-name").textContent = placeLabel(place(locationDraft[1]));
  }
  function editPlace(i: 0 | 1) {
    editingSlot = i;
    $("settings-search").hidden = false;
    $("settings-query").value = "";
    $("settings-query").setAttribute(
      "aria-label",
      i === 0 ? "自宅の地点を検索" : "職場の地点を検索",
    );
    $("settings-query").placeholder =
      i === 0 ? "自宅の地点を検索" : "職場の地点を検索";
    settingsFilter();
    $("settings-query").focus();
  }
  function settingsFilter() {
    renderMatches(
      $("settings-query"),
      $("settings-list"),
      $("settings-search-status"),
      (id) => {
        locationDraft[editingSlot] = id;
        showDraft();
        $("settings-search").hidden = true;
        $(editingSlot === 0 ? "usual-edit" : "office-edit").focus();
      },
    );
  }
  $("settings-query").oninput = settingsFilter;
  $("usual-edit").onclick = () => editPlace(0);
  $("office-edit").onclick = () => editPlace(1);
  $("settings-open").onclick = () => {
    locationDraft = [...prefs];
    showDraft();
    $("settings-search").hidden = true;
    settings.showModal();
    $("usual-edit").focus();
  };
  $("settings-cancel").onclick = () => settings.close();
  settings.addEventListener("close", () => $("settings-open").focus());
  const settingsFeedback = $("settings-feedback"),
    settingsStatus = $("settings-status");
  let settingsFeedbackTimer: number | undefined;
  function clearSettingsFeedback() {
    clearTimeout(settingsFeedbackTimer);
    settingsStatus.textContent = "";
    delete settingsFeedback.dataset.state;
    $("settings-dismissible").hidden = true;
  }
  function showSettingsFeedback(saved: boolean) {
    clearTimeout(settingsFeedbackTimer);
    settingsFeedback.dataset.state = saved ? "success" : "error";
    $("settings-dismissible").hidden = saved;
    settingsStatus.textContent = saved
      ? "地点設定を保存しました。"
      : "このブラウザーでは保存できないため、変更は今回だけ反映されます。";
    if (saved)
      settingsFeedbackTimer = window.setTimeout(clearSettingsFeedback, 3000);
  }
  $("settings-dismissible").onclick = () => {
    clearSettingsFeedback();
    $("settings-open").focus();
  };
  $("settings-form").onsubmit = (e) => {
    e.preventDefault();
    if (document.activeElement === $("settings-query")) return;
    prefs = [...locationDraft];
    let saved = true;
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      saved = false;
    }
    settings.close();
    if (!$("forecast-page").hidden) refresh();
    showSettingsFeedback(saved);
  };

  const finite = (n: number | null): n is number => Number.isFinite(n);
  function icon({ base, phenomena, pair }: ReturnType<typeof period>) {
    const sun =
      '<circle cx="36" cy="30" r="21" fill="#ffb638"/><circle cx="36" cy="30" r="26" stroke="#ffc659" stroke-width="2" fill="none"/>';
    const cloud =
      '<path d="M17 44a12 12 0 0 1 0-24 18 18 0 0 1 35-1 13 13 0 0 1 2 25Z" fill="#849eb9"/><path d="M12 43a10 10 0 1 1 9-18 14 14 0 0 1 26 1 9 9 0 1 1 4 17Z" fill="white"/>';
    const marks = {
      雨: '<path d="M-5 -5l-4 10M2 -5l-4 10M9 -5L5 5" stroke="#2176c5" stroke-width="3.5" stroke-linecap="round"/>',
      雪: '<path d="M0 -8V8M-7 -4L7 4M7 -4L-7 4M-3 -6L0 -4L3 -6M-3 6L0 4L3 6" stroke="#247fac" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
      雷雨: '<path d="M-2 -11H8L2 -2H8L-7 10L-3 1H-9Z" fill="#ffbc22" stroke="#a96200" stroke-linejoin="round" stroke-width="1.4"/>',
    };
    const fog =
      '<path d="M15 32H57M21 39H51" stroke="#73899f" stroke-width="3" stroke-linecap="round"/>';
    const shape = (kind: string) =>
      kind === "晴れ" ? sun : kind === "霧" ? cloud + fog : cloud;
    const layer = (kind: string, x: number, y: number, scale: number) =>
      `<g data-sky="${kind}" transform="translate(${x} ${y}) scale(${scale})">${shape(kind)}</g>`;
    const svg = (body: string) =>
      `<svg aria-hidden="true" viewBox="0 0 72 62">${body}</svg>`;
    if (pair) {
      const { first, second, later } = pair;
      if (later) {
        const arrow =
          '<path d="M41 12h19m-7-7 7 7-7 7" fill="none" stroke="#25547c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
        return svg(
          layer(first, -2, 2, 0.56) +
            arrow +
            layer(second, 28, second === "晴れ" ? 25 : 31, 0.64),
        );
      }
      return svg(layer(second, 25, 1, 0.65) + layer(first, -3, 15, 0.81));
    }
    if (!phenomena.length) return svg(base ? shape(base) : "");
    const backdrop =
      base === "晴れ"
        ? layer(base, 28, 0, 0.59) + layer("曇り", 0, 10, 0.82)
        : shape(base ?? "曇り");
    const symbols = phenomena.map((kind, i) => {
      const x = 36 + (i - (phenomena.length - 1) / 2) * 22;
      const drop = '<path d="M0 -10Q-12 3 0 8Q12 3 0 -10Z" fill="#2176c5"/>';
      const mark =
        base && kind === "雨" && phenomena.length === 1 ? drop : marks[kind];
      return `<g data-weather="${kind}" transform="translate(${x} 51)">${mark}</g>`;
    });
    return svg(backdrop + symbols.join(""));
  }
  const selectedHours = new Map<string, number>();
  let displayDay = "";
  let offset = 0;
  function chooseDay(value: number) {
    if (offset === value && displayDay === forecastDay(Date.now())) return;
    offset = value;
    void refresh();
  }
  $("today").onclick = () => chooseDay(0);
  $("tomorrow").onclick = () => chooseDay(1);
  let timer: number;
  let updateTime: ((hour: number) => void) | undefined;
  function syncClock() {
    window.clearTimeout(timer);
    if (document.hidden || $("forecast-page").hidden) return;
    const now = Date.now();
    timer = window.setTimeout(syncClock, 3600000 - (now % 3600000));
    if (displayDay !== forecastDay(now)) {
      void refresh();
      return;
    }
    updateTime?.(new Date(now + 9 * 3600000).getUTCHours());
  }

  function render({ max, min, uv, codes, mm }: Forecast, id: string) {
    $("periods").innerHTML = [0, 6, 12, 18]
      .map((h) => {
        const summary = period(codes.slice(h, h + 7));
        return (
          "<div><small>" +
          h +
          "–" +
          (h + 6) +
          "時</small>" +
          icon(summary) +
          "<b>" +
          summary.label.replace("雷雨", "<span>雷雨</span>") +
          "</b>" +
          (summary.partial ? "<small>一部欠測</small>" : "") +
          "</div>"
        );
      })
      .join("");
    const temp = (n: number | null) => (finite(n) ? `${n}°C` : "欠測");
    $("high").textContent = temp(max);
    $("low").textContent = temp(min);
    $("uv").textContent = finite(uv)
      ? (uv < 3
          ? "弱"
          : uv < 6
            ? "中"
            : uv < 8
              ? "強"
              : uv < 11
                ? "超強"
                : "最強") +
        " " +
        uv
      : "欠測";
    const cap = Math.max(5, Math.ceil(Math.max(...mm.filter(finite))));
    $("scale").textContent = `上限 ${cap} mm`;
    $("bars").replaceChildren();
    const buttons = mm.map((n, h) => {
      const b = document.createElement("button");
      const value = `${h}–${h + 1}時　${finite(n) ? `${n} mm` : "欠測"}`;
      b.setAttribute("aria-label", value);
      if (!finite(n)) b.innerHTML = "<span>×</span>";
      else if (n > 0) {
        const bar = document.createElement("i");
        bar.style.height = `${(n / cap) * 100}%`;
        b.append(bar);
      }
      b.onclick = () => {
        selectedHours.set(id, h);
        select(h);
      };
      $("bars").append(b);
      return b;
    });
    function select(hour: number | undefined) {
      buttons.forEach((button, h) => {
        pressed(button, h === hour);
      });
      $("read").textContent =
        hour === undefined ? "" : buttons[hour].getAttribute("aria-label");
    }
    updateTime = (hour) => {
      Array.from($("periods").children).forEach((period, index) => {
        if (offset === 0 && index === Math.floor(hour / 6))
          period.setAttribute("aria-current", "time");
        else period.removeAttribute("aria-current");
      });
      select(selectedHours.get(id) ?? (offset === 0 ? hour : undefined));
    };
  }
  async function refresh() {
    const token = ++version,
      i = slot === 2 ? dest : prefs[slot];
    const row = place(i),
      [, , , , latitude, longitude, pointLabel] = row;
    const startedAt = Date.now();
    const day = forecastDay(startedAt);
    if (displayDay && displayDay !== day) {
      selectedHours.clear();
      offset = 0;
    }
    displayDay = day;
    const target = forecastDay(startedAt, offset);
    const date = new Date(target);
    updateTime = undefined;
    $("periods").replaceChildren();
    pressed($("today"), offset === 0);
    pressed($("tomorrow"), offset === 1);
    $("date").textContent =
      `${date.getUTCMonth() + 1}月${date.getUTCDate()}日（${"日月火水木金土"[date.getUTCDay()]}）`;
    $("place").textContent = placeLabel(row);
    $("point-label").textContent = pointLabel ?? "";
    $("forecast").hidden = $("rain").hidden = $("retry").hidden = true;
    $("status").textContent = "予報を取得中…";
    try {
      const params = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        timezone: "Asia/Tokyo",
        forecast_days: "3",
        hourly: "precipitation,weather_code",
        daily: "temperature_2m_max,temperature_2m_min,uv_index_max",
      });
      const { forecast: result, retrievedAt } = await loadForecast(
        `https://api.open-meteo.com/v1/forecast?${params}`,
        day,
        forecastDay(startedAt, 1),
        { day: target, next: forecastDay(startedAt, offset + 1) },
      );
      if (token !== version) return;
      if (forecastDay(Date.now()) !== day) {
        void refresh();
        return;
      }
      render(result, `${i}:${target}`);
      $("forecast").hidden = $("rain").hidden = false;
      $("status").textContent =
        "Open-Meteo の予報 ｜ " +
        new Date(retrievedAt).toLocaleTimeString("ja-JP", {
          timeZone: "Asia/Tokyo",
          hour: "2-digit",
          minute: "2-digit",
        }) +
        " 取得";
      syncClock();
    } catch {
      if (token !== version) return;
      $("status").textContent = "予報を取得できませんでした。";
      $("retry").hidden = false;
    }
  }
  document.addEventListener("visibilitychange", syncClock);
  window.addEventListener("pageshow", syncClock);
  $("retry").onclick = refresh;
  route();
}

async function loadMunicipalities() {
  try {
    const response = await fetch(municipalitiesUrl);
    if (!response.ok) throw new Error("Municipality request failed");
    start(await response.json());
  } catch {
    $("status").textContent =
      "地点データを読み込めませんでした。ページを再読み込みしてください。";
  }
}
void loadMunicipalities();

import municipalitiesUrl from "./data/municipalities.json?url";
import { createForecastLoader, forecastDay } from "./forecast-cache";
import { decodeForecast, type Forecast } from "./forecast-data";
import {
  findPlaces,
  LEGACY_PLACES,
  loadPlaces,
  type Municipality,
} from "./locations";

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
  function condition(c: number | null) {
    if (!finite(c)) return "欠測";
    if (c <= 1) return "晴れ";
    if (c <= 3) return "曇り";
    if (c <= 48) return "霧";
    if (c >= 95) return "雷雨";
    return (c >= 71 && c <= 77) || c === 85 || c === 86 ? "雪" : "雨";
  }
  function period(a: Forecast["codes"]) {
    const labels = a.map(condition);
    const common = (items: string[]) =>
      items
        .slice()
        .sort(
          (x, y) =>
            items.filter((v) => v === y).length -
            items.filter((v) => v === x).length,
        )[0];
    const first = common(labels.slice(0, 3)),
      last = common(labels.slice(3));
    return labels.every((x) => x === "欠測")
      ? "欠測"
      : labels.includes("欠測")
        ? "一部欠測"
        : first === last
          ? first
          : `${first}→${last}`;
  }
  function icon(label: string) {
    const sun =
      '<circle cx="36" cy="30" r="21" fill="#ffb638"/><circle cx="36" cy="30" r="26" stroke="#ffc659" stroke-width="2" fill="none"/>';
    const cloud =
      '<path d="M17 44a12 12 0 0 1 0-24 18 18 0 0 1 35-1 13 13 0 0 1 2 25Z" fill="#849eb9"/><path d="M12 43a10 10 0 1 1 9-18 14 14 0 0 1 26 1 9 9 0 1 1 4 17Z" fill="white"/>';
    const drops =
      '<path d="M23 49l-4 8m18-8-4 8m18-8-4 8" stroke="#287dc8" stroke-width="4" stroke-linecap="round"/>';
    return (
      '<svg aria-hidden="true" viewBox="0 0 72 62">' +
      (label === "晴れ"
        ? sun
        : label.includes("欠測")
          ? ""
          : cloud +
            (/雨/.test(label)
              ? drops
              : label === "雪"
                ? '<text x="26" y="59">❄</text>'
                : "")) +
      "</svg>"
    );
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
        const label = period(codes.slice(h, h + 6));
        return (
          "<div><small>" +
          h +
          "–" +
          (h + 6) +
          "時</small>" +
          icon(label.split("→").pop() ?? label) +
          "<b>" +
          label +
          "</b></div>"
        );
      })
      .join("");
    const temp = (n: number | null) => (finite(n) ? `${n}°C` : "欠測");
    $("high").textContent = temp(max);
    $("low").textContent = temp(min);
    $("uv").textContent = finite(uv)
      ? (uv < 3
          ? "弱い"
          : uv < 6
            ? "中程度"
            : uv < 8
              ? "強い"
              : uv < 11
                ? "非常に強い"
                : "極端に強い") +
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

import { expect, test } from "@playwright/test";
import { LEGACY_KEYS } from "../src/locations";

function forecast(day: string, next: string, rain: Record<number, number>) {
  const time = [
    ...Array.from(
      { length: 24 },
      (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`,
    ),
    `${next}T00:00`,
  ];
  return {
    hourly: {
      time,
      precipitation: time.map((_, hour) => rain[hour] ?? 0),
      weather_code: time.map(() => 0),
    },
    daily: {
      time: [day],
      temperature_2m_max: [23],
      temperature_2m_min: [12],
      uv_index_max: [3],
    },
  };
}

const api = "https://api.open-meteo.com/**";
function twoDays() {
  const first = forecast("2026-12-15", "2026-12-16", { 6: 2.5, 7: 0.1, 24: 3 });
  const second = forecast("2026-12-16", "2026-12-17", { 1: 1, 24: 8.5 });
  return {
    hourly: {
      time: [...first.hourly.time.slice(0, 24), ...second.hourly.time],
      precipitation: [
        ...first.hourly.precipitation.slice(0, 8),
        null,
        ...first.hourly.precipitation.slice(9),
        ...second.hourly.precipitation.slice(1),
      ],
      weather_code: [...Array(24).fill(0), ...Array(25).fill(61)],
    },
    daily: {
      time: ["2026-12-15", "2026-12-16"],
      temperature_2m_max: [23, 17],
      temperature_2m_min: [12, 9],
      uv_index_max: [3, 1],
    },
  };
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-15T05:58:00+09:00") });
  await page.clock.pauseAt(new Date("2026-12-15T05:59:59+09:00"));
  await page.route(api, (route) =>
    route.fulfill({
      json: twoDays(),
    }),
  );
  await page.goto("/");
});

test("tracks JST boundaries and selects the hour ending at the API timestamp", async ({
  page,
}) => {
  const current = page.locator("#periods [aria-current=time]");
  const selected = page.locator("#bars [aria-pressed=true]");
  await expect(current).toContainText("0–6時");
  await expect(current).not.toHaveCSS("box-shadow", "none");
  await expect(page.locator("#read")).toHaveText("5–6時 2.5 mm");
  await expect(page.locator("#scale")).toHaveText("上限 5 mm");
  await page.clock.fastForward(1000);
  await expect(current).toContainText("6–12時");
  await expect(page.locator("#read")).toHaveText("6–7時 0.1 mm");
  await expect(selected.locator("i")).toHaveAttribute("style", "height: 2%;");
  await page.clock.fastForward("06:00:00");
  await expect(current).toContainText("12–18時");
  await expect(selected).toHaveAccessibleName("12–13時 0 mm");
  await page.clock.fastForward("11:00:00");
  await expect(current).toContainText("18–24時");
  await expect(selected).toHaveAccessibleName("23–24時 3 mm");
  await page.route(api, (route) =>
    route.fulfill({
      json: forecast("2026-12-16", "2026-12-17", { 1: 1 }),
    }),
  );
  await page.clock.fastForward("01:00:00");
  await expect(current).toContainText("0–6時");
  await expect(selected).toHaveAccessibleName("0–1時 1 mm");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("keeps a manual choice across cached renders and fresh forecasts for that place", async ({
  page,
}) => {
  await page.locator("#bars button").first().tap();
  await page.locator("#work-tab").tap();
  await expect(page.locator("#read")).toHaveText("5–6時 2.5 mm");
  await page.route(api, (route) =>
    route.fulfill({
      json: forecast("2026-12-15", "2026-12-16", { 1: 12.5 }),
    }),
  );
  await page.locator("#home").tap();
  await expect(page.locator("#read")).toHaveText("0–1時 0 mm");
  await page.clock.fastForward("00:11:00");
  await expect(page.locator("#periods [aria-current=time]")).toContainText(
    "6–12時",
  );
  await page.locator("#home").tap();
  await expect(page.locator("#scale")).toHaveText("上限 13 mm");
  await expect(page.locator("#read")).toHaveText("0–1時 12.5 mm");
  const ratio = await page
    .locator("#bars [aria-pressed=true] i")
    .evaluate(
      (el) =>
        el.getBoundingClientRect().height /
        (el.parentElement?.clientHeight ?? 0),
    );
  expect(ratio).toBeCloseTo(12.5 / 13, 3);
});

test("drops yesterday's selection on resume and hides stale data until retry", async ({
  page,
}) => {
  await page.locator("#tomorrow").tap();
  await page.locator("#bars button").last().tap();
  await page.route(api, (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await page.clock.setSystemTime(new Date("2026-12-16T00:00:00+09:00"));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.locator("#retry")).toBeVisible();
  await expect(page.locator("#periods [aria-current]")).toHaveCount(0);
  await expect(page.locator("#rain")).toBeHidden();
  await page.route(api, (route) =>
    route.fulfill({
      json: forecast("2026-12-16", "2026-12-17", {}),
    }),
  );
  await page.locator("#retry").tap();
  await expect(page.locator("#date")).toContainText("12月16日");
  await expect(page.locator("#periods [aria-current=time]")).toContainText(
    "0–6時",
  );
  await expect(page.locator("#read")).toHaveText("0–1時 0 mm");
  await expect(page.locator("#scale")).toHaveText("上限 5 mm");
});

test("shows weather and switches destinations without overwriting the home location", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "地点表示" });
  const home = nav.getByRole("button", { name: "自宅" });
  const office = nav.getByRole("button", { name: "職場" });
  const search = nav.getByRole("button", { name: "行き先検索" });
  await expect(home).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", { name: /東京都 府中市/ }),
  ).toBeVisible();
  await expect(page.getByText("23°C")).toBeVisible();
  await expect(page.locator("#uv")).toHaveText("中 3");
  await expect(
    page.getByRole("button", { name: /5.6時.*2\.5 mm/ }),
  ).toBeVisible();
  await office.tap();
  await expect(office).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", { name: /東京都 新宿区/ }),
  ).toBeVisible();
  await search.tap();
  await expect(search).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("searchbox", { name: "地点を検索" })
    .fill("広島県 府中市");
  await page.getByRole("button", { name: "広島県 府中市", exact: true }).tap();
  await expect(
    page.getByRole("heading", { name: "広島県 府中市", exact: true }),
  ).toBeVisible();
  await expect(search).toHaveAttribute("aria-pressed", "true");
  await home.tap();
  await expect(
    page.getByRole("heading", { name: /東京都 府中市/ }),
  ).toBeVisible();
});

test("migrates legacy codes before editing and preserves both older settings", async ({
  page,
}) => {
  await expect(page.locator("#place")).toHaveText("東京都 府中市");
  const old = {
    [LEGACY_KEYS.v2]: '["34208","13206"]',
    [LEGACY_KEYS.v1]: "[1,2]",
  };
  await page.evaluate((values) => {
    for (const [key, value] of Object.entries(values))
      localStorage.setItem(key, value);
  }, old);
  await page.reload();
  await expect(page.locator("#place")).toHaveText("広島県 府中市");
  const settings = () => page.evaluate(() => ({ ...localStorage }));
  expect(await settings()).toMatchObject({
    ...old,
    "weather-forecast.v2": old[LEGACY_KEYS.v2],
  });
  await page.locator("#work-tab").tap();
  await expect(page.locator("#place")).toHaveText("東京都 府中市");
  await page.locator("#settings-open").tap();
  await page.getByRole("button", { name: "職場の地点を変更" }).tap();
  await page.locator("#settings-query").fill("福岡県那珂川市");
  await page
    .getByRole("button", { name: "福岡県 那珂川市", exact: true })
    .tap();
  await page.getByRole("button", { name: "保存", exact: true }).tap();
  await page.reload();
  await expect(page.locator("#place")).toHaveText("福岡県 那珂川市");
  expect(await settings()).toMatchObject({
    ...old,
    "weather-forecast.v2": '["34208","40231"]',
  });
});
test("recovers legacy indices even when automatic storage fails, and retries on reload", async ({
  page,
}) => {
  await expect(page.locator("#place")).toHaveText("東京都 府中市");
  await page.evaluate((keys) => {
    localStorage.setItem(keys.v1, "[1,2]");
    localStorage.setItem(keys.v2, "bad");
  }, LEGACY_KEYS);
  const block = await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "weather-forecast.v2")
        throw new DOMException("quota", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await page.reload();
  await expect(page.locator("#place")).toHaveText("東京都 新宿区");
  expect(
    await page.evaluate(() => localStorage.getItem("weather-forecast.v2")),
  ).toBeNull();
  await block.dispose();
  await page.reload();
  await expect(page.locator("#place")).toHaveText("東京都 新宿区");
  expect(
    await page.evaluate(() => localStorage.getItem("weather-forecast.v2")),
  ).toBe('["13104","34208"]');
  await page.goto("/#destination-0");
  await expect(page.locator("#place")).toHaveText("東京都 府中市");
});

test("persists the home location and leaves a cancelled office change unsaved", async ({
  page,
}) => {
  const settings = page.getByRole("button", { name: "地点設定" });
  const dialog = page.getByRole("dialog", { name: "地点設定" });
  await settings.tap();
  await dialog.getByRole("button", { name: "自宅の地点を変更" }).tap();
  await dialog
    .getByRole("searchbox", { name: "自宅の地点を検索" })
    .fill("福岡県那珂川市");
  await dialog
    .getByRole("button", { name: "福岡県 那珂川市", exact: true })
    .tap();
  await dialog.getByRole("button", { name: "保存", exact: true }).tap();
  await expect(page.getByText("地点設定を保存しました。")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "福岡県 那珂川市", exact: true }),
  ).toBeVisible();
  await settings.tap();
  await dialog.getByRole("button", { name: "職場の地点を変更" }).tap();
  await dialog
    .getByRole("searchbox", { name: "職場の地点を検索" })
    .fill("広島県府中市");
  await dialog
    .getByRole("button", { name: "広島県 府中市", exact: true })
    .tap();
  await dialog.getByRole("button", { name: "キャンセル" }).tap();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "職場" })
    .tap();
  await expect(
    page.getByRole("heading", { name: /東京都 新宿区/ }),
  ).toBeVisible();
});

test("failed forecasts hide the previous place's data until retry succeeds", async ({
  page,
}) => {
  await expect(page.getByText("23°C")).toBeVisible();
  const status = page.locator("#status");
  const spinner = status.locator('[aria-hidden="true"]');
  const height = await status.evaluate((el) => el.clientHeight);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    api,
    async (route) => {
      await pending;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "職場", exact: true }).tap();
  await expect(status).toMatchAriaSnapshot("- status: 予報を取得中…");
  await expect(spinner).toHaveCSS("animation-name", /spin/);
  await expect(spinner).toHaveCSS("opacity", "1");
  expect(await status.evaluate((el) => el.clientHeight)).toBe(height);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(spinner).toHaveCSS("animation-name", "none");
  await expect(spinner).toBeVisible();
  release();
  const retry = page.getByRole("button", { name: "再試行" });
  await expect(retry).toBeVisible();
  await expect(spinner).toBeHidden();
  await expect(page.getByText("23°C")).toBeHidden();
  await retry.tap();
  await expect(page.getByText("23°C")).toBeVisible();
  await expect(retry).toBeHidden();
  await expect(status).toContainText("Open-Meteo");
});

test("keeps weather and municipality attribution in the mobile footer", async ({
  page,
}) => {
  const footer = page.locator("footer");
  await expect(
    footer.getByRole("link", { name: "Open-Meteo" }),
  ).toHaveAttribute("href", "https://open-meteo.com/");
  await expect(footer.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by/4.0/",
  );
  await expect(footer).toContainText("天気を4区分に集計");
  await expect(
    footer.getByRole("link", { name: /国土交通省/ }),
  ).toHaveAttribute(
    "href",
    "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P05-v3_0.html",
  );
  await expect(footer).not.toContainText(
    /日本時間|開発版|表示は予報です|地理院地図/,
  );
});

test("switches the complete day from one response and remembers rain per date", async ({
  page,
}) => {
  const today = page.locator("#today"),
    tomorrow = page.locator("#tomorrow");
  const read = page.locator("#read");
  await page.locator("#bars button").last().tap();
  await expect(read).toHaveText("23–24時 3 mm");
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().startsWith("https://api.open-meteo.com/"))
      requests.push(req.url());
  });
  await tomorrow.tap();
  await expect(tomorrow).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#date")).toContainText("12月16日");
  await expect(page.locator("#periods [aria-current]")).toHaveCount(0);
  await expect(page.locator("#periods b")).toHaveText(["雨", "雨", "雨", "雨"]);
  await expect(page.locator("#high")).toHaveText("17°C");
  await expect(page.locator("#low")).toHaveText("9°C");
  await expect(page.locator("#uv")).toHaveText("弱 1");
  const selected = page.locator("#bars [aria-pressed=true]");
  await expect(selected).toHaveCount(0);
  await expect(read).toBeEmpty();
  await page.locator("#bars button").first().tap();
  await expect(selected).toHaveAccessibleName("0–1時 1 mm");
  await expect(read).toHaveText("0–1時 1 mm");
  await expect(page.locator("#scale")).toHaveText("上限 9 mm");
  await page.locator("#bars button").last().tap();
  await expect(read).toHaveText("23–24時 8.5 mm");
  await today.tap();
  await expect(read).toHaveText("23–24時 3 mm");
  await tomorrow.tap();
  await expect(read).toHaveText("23–24時 8.5 mm");
  await page.reload();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(read).toHaveText("5–6時 2.5 mm");
  expect(requests).toHaveLength(0);
});

test("keeps tomorrow across locations on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#tomorrow").tap();
  await page.locator("#work-tab").tap();
  await expect(page.locator("#place")).toContainText("新宿区");
  await expect(page.locator("#high")).toHaveText("17°C");
  await page.locator("#search").tap();
  await page.locator("#query").fill("南アルプス市");
  await page.getByRole("button", { name: /山梨県 南アルプス市/ }).tap();
  await expect(page.locator("#place")).toContainText("南アルプス市");
  await expect(page.locator("#bars [aria-pressed=false]")).toHaveCount(24);
  await expect(page.locator("#read")).toBeEmpty();
  await expect(page.locator("#tomorrow")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("zero rainfall stays blank and selectable on both days", async ({
  page,
}) => {
  const hours = page.locator("#bars button");
  const read = page.locator("#read");
  await expect(hours).toHaveCount(24);
  await expect(hours.nth(6).locator("i")).toBeVisible();
  await expect(hours.nth(7)).toHaveText("×");
  await expect(hours.nth(7)).toHaveAccessibleName("7–8時 欠測");
  await hours.nth(7).tap();
  await expect(page.locator("#bars [aria-pressed=true]")).toHaveAccessibleName(
    "7–8時 欠測",
  );
  await expect(read).toHaveText("7–8時 欠測");
  for (const day of ["today", "tomorrow"]) {
    await page.locator(`#${day}`).tap();
    const dry = hours.nth(2);
    await expect(dry).toHaveAccessibleName("2–3時 0 mm");
    await expect(dry.locator("*")).toHaveCount(0);
    await dry.tap();
    await expect(dry).toHaveAttribute("aria-pressed", "true");
    await expect(read).toHaveText("2–3時 0 mm");
    await expect(dry.locator("*")).toHaveCount(0);
    await hours.nth(3).press("Enter");
    await expect(read).toHaveText("3–4時 0 mm");
  }
});

test("shows brief rain, snow, lightning and mixed symbols with missing hours", async ({
  page,
}) => {
  const data = twoDays();
  data.hourly.weather_code.splice(
    0,
    25,
    3,
    61,
    3,
    3,
    3,
    3,
    0,
    0,
    0,
    0,
    0,
    0,
    71,
    3,
    3,
    3,
    3,
    3,
    95,
    61,
    71,
    95,
    3,
    3,
    null,
  );
  await page.route(api, (route) => route.fulfill({ json: data }));
  await page.locator("#work-tab").tap();
  const cards = page.locator("#periods > div");
  await expect(cards.locator("b")).toHaveText([
    "曇り時々雨",
    "晴れ時々雪",
    "曇り時々雷雨",
    "雨・雪・雷雨時々曇り",
  ]);
  for (const [i, kind] of ["雨", "雪", "雷雨"].entries()) {
    await expect(
      cards.nth(i).locator(`[data-weather="${kind}"] path`),
    ).toBeVisible();
    await expect(
      cards.last().locator(`[data-weather="${kind}"] path`),
    ).toBeVisible();
  }
  await expect(cards.last()).toContainText("一部欠測");
});

test("06:00 and next midnight rain match the preceding bars and cards", async ({
  page,
}) => {
  const data = twoDays();
  data.hourly.weather_code.fill(3);
  data.hourly.precipitation.fill(0);
  for (const h of [6, 24, 48]) {
    data.hourly.weather_code[h] = 61;
    data.hourly.precipitation[h] = 1;
  }
  await page.route(api, (route) => route.fulfill({ json: data }));
  await page.locator("#work-tab").tap();
  const cards = page.locator("#periods b");
  await expect(cards).toHaveText(["曇り時々雨", "曇り", "曇り", "曇り時々雨"]);
  const bars = page.locator("#bars button");
  await expect(bars.nth(5)).toHaveAccessibleName("5–6時 1 mm");
  await expect(bars.last()).toHaveAccessibleName("23–24時 1 mm");
  await page.locator("#tomorrow").tap();
  await expect(cards).toHaveText(["曇り", "曇り", "曇り", "曇り時々雨"]);
  await expect(bars.first()).toHaveAccessibleName("0–1時 0 mm");
  await expect(bars.last()).toHaveAccessibleName("23–24時 1 mm");
});

test("shows compact UV levels at each boundary and preserves missing values", async ({
  page,
}) => {
  await expect(page.locator("#uv")).toHaveText("中 3");
  for (const [value, expected] of [
    [2.9, "弱 2.9"],
    [3, "中 3"],
    [5.9, "中 5.9"],
    [6, "強 6"],
    [7.9, "強 7.9"],
    [8, "超強 8"],
    [10.9, "超強 10.9"],
    [11, "最強 11"],
    [null, "欠測"],
  ] as const) {
    const data = twoDays();
    await page.route(
      api,
      (route) =>
        route.fulfill({
          json: { ...data, daily: { ...data.daily, uv_index_max: [value, 1] } },
        }),
      { times: 1 },
    );
    await page.clock.fastForward("00:11:00");
    await page.locator("#home").tap();
    await expect(page.locator("#uv")).toHaveText(expected);
  }
});

test("orders changing skies and layers occasional conditions", async ({
  page,
}) => {
  const data = twoDays();
  const change = (from: number, to: number) => [from, from, from, to, to, to];
  data.hourly.weather_code = [
    ...change(0, 3),
    ...change(3, 0),
    ...change(0, 45),
    ...change(45, 0),
    ...change(3, 45),
    ...change(45, 3),
    ...[0, 0, 3, 0, 0, 0],
    ...[3, 3, 61, 3, 3, 3],
    0,
  ];
  await page.route(api, (route) => route.fulfill({ json: data }));
  await page.locator("#work-tab").tap();
  const icons = page.locator("#periods svg");
  const checkChange = async (i: number, from: string, to: string) => {
    await expect(page.locator("#periods b").nth(i)).toHaveText(`${from}→${to}`);
    const layers = icons.nth(i).locator("[data-sky]");
    await expect(layers.first()).toHaveAttribute("data-sky", from);
    await expect(layers.last()).toHaveAttribute("data-sky", to);
    const arrow = icons.nth(i).locator(":scope > path");
    const [start, bend, tip] = await arrow.evaluate((path: SVGPathElement) =>
      [0, 12, 24].map((distance) => {
        const { x, y } = path.getPointAtLength(distance);
        return { x, y };
      }),
    );
    expect(bend.x - start.x).toBeGreaterThan(Math.abs(bend.y - start.y));
    expect(tip.y - bend.y).toBeGreaterThan(Math.abs(tip.x - bend.x));
  };
  await checkChange(0, "晴れ", "曇り");
  await checkChange(1, "曇り", "晴れ");
  await checkChange(2, "晴れ", "霧");
  await checkChange(3, "霧", "晴れ");
  await page.locator("#tomorrow").tap();
  await checkChange(0, "曇り", "霧");
  await checkChange(1, "霧", "曇り");
  await expect(page.locator("#periods b").nth(2)).toHaveText("晴れ時々曇り");
  await expect(page.locator("#periods b").last()).toHaveText("曇り時々雨");
  await expect(icons.nth(2).locator(":scope > path")).toHaveCount(0);
  await expect(icons.last().locator('[data-weather="雨"] path')).toBeVisible();
  data.hourly.weather_code.fill(0);
  await page.clock.fastForward("00:11:00");
  await page.locator("#home").tap();
  await expect(page.locator("#periods b")).toHaveText(Array(4).fill("晴れ"));
  await expect(icons.locator("circle")).toHaveCount(8);
});

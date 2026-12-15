import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const day = "2026-12-15",
    next = "2026-12-16";
  const time = [
    ...Array.from(
      { length: 24 },
      (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`,
    ),
    `${next}T00:00`,
  ];
  await page.clock.setFixedTime(new Date("2026-12-15T03:00:00Z"));
  await page.route("https://api.open-meteo.com/**", (route) =>
    route.fulfill({
      json: {
        hourly: {
          time,
          precipitation: time.map((_, hour) => (hour === 6 ? 2.5 : 0)),
          weather_code: time.map(() => 0),
        },
        daily: {
          time: [day],
          temperature_2m_max: [23],
          temperature_2m_min: [12],
          uv_index_max: [3],
        },
      },
    }),
  );
  await page.goto("/");
});

test("shows weather and switches destinations without overwriting the usual place", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "地点表示" });
  const usual = nav.getByRole("button", { name: "普段" });
  const office = nav.getByRole("button", { name: "職場" });
  const search = nav.getByRole("button", { name: "行き先検索" });
  await expect(usual).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", { name: /東京都 府中市/ }),
  ).toBeVisible();
  await expect(page.getByText("23°C")).toBeVisible();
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
  await usual.tap();
  await expect(
    page.getByRole("heading", { name: /東京都 府中市/ }),
  ).toBeVisible();
});

test("persists the usual place and leaves a cancelled office change unsaved", async ({
  page,
}) => {
  const settings = page.getByRole("button", { name: "地点設定" });
  const dialog = page.getByRole("dialog", { name: "地点設定" });
  await settings.tap();
  await dialog.getByRole("button", { name: "普段の地点を変更" }).tap();
  await dialog
    .getByRole("searchbox", { name: "普段の地点を検索" })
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
  await page.route(
    "https://api.open-meteo.com/**",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "職場", exact: true }).tap();
  const retry = page.getByRole("button", { name: "再試行" });
  await expect(retry).toBeVisible();
  await expect(page.getByText("23°C")).toBeHidden();
  await retry.tap();
  await expect(page.getByText("23°C")).toBeVisible();
  await expect(retry).toBeHidden();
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

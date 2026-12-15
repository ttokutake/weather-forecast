import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.WEATHER_TEST_PORT ?? 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("WEATHER_TEST_PORT must be a TCP port between 1 and 65535");
}
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: Boolean(process.env.CI),
  reporter: process.env.CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : "list",
  use: {
    baseURL: url,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium-mobile",
      use: {
        ...devices["Pixel 7"],
        channel: process.env.WEATHER_BROWSER_CHANNEL,
      },
    },
  ],
  webServer: {
    command: "node scripts/preview.mjs",
    env: { WEATHER_PREVIEW_PORT: String(port) },
    url,
    reuseExistingServer: false,
  },
});

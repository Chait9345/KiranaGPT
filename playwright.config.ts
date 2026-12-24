import { defineConfig, devices } from "@playwright/test";
import { APP_PORT, GATEWAY_PORT, appEnv } from "./tests/bench/env.mjs";

// Browser tests run against a private copy of the backend (tests/bench), never
// the live project. Build first with `npm run build:bench`.
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    trace: "retain-on-failure",
    launchOptions: process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, grepInvert: /@phone/ },
    { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone|@both/ },
  ],
  webServer: [
    { command: "node tests/bench/start.mjs", url: `http://127.0.0.1:${GATEWAY_PORT}/ready`, reuseExistingServer: true },
    { command: `npx next start -H 127.0.0.1 -p ${APP_PORT}`, url: `http://127.0.0.1:${APP_PORT}/sign-in`, env: appEnv, reuseExistingServer: true },
  ],
});

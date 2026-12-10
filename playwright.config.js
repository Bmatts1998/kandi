"use strict";

const { defineConfig, devices } = require("@playwright/test");

const PORT = Number(process.env.KANDI_TEST_PORT || 8799);
const baseURL = process.env.KANDI_TEST_URL || `http://127.0.0.1:${PORT}`;

module.exports = defineConfig({
  testDir: "./tests",
  // Only browser specs. The node:test unit files (*.test.js) set KANDI_SQLITE_PATH to temp DBs at import.
  testMatch: "**/*.spec.js",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL,
    ...devices["iPhone 13"],
    browserName: "webkit",
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: process.env.KANDI_TEST_URL
    ? undefined
    : {
        // NAV_V2=1 runs the whole suite against the 6-tab nav (default: classic nav).
        // FIND_MY_CREW_V2=1 matches prod so the Map tab is present in both modes.
        command: `PORT=${PORT} INVITE_ONLY=0 SCREENING_NOTICE_ENFORCE=off TERMS_REACCEPT_GATE=1 DATABASE_URL= SEED_ON_BOOT=1 EMAIL_VERIFICATION=off FIND_MY_CREW_V2=1 NAV_V2=${process.env.NAV_V2 === "1" ? "1" : ""} node src/server.js`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});

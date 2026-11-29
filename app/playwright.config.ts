import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests drive a real browser against the app and the local copy of QIE mainnet.
 * Start the chain first: `contracts/script/dev-chain.sh`.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3210",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.E2E_VIDEO ? "on" : "off",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] }, testIgnore: /engines\.spec/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /engines\.spec/ },
    // Other engines have no virtual passkey device, so they run only the journeys that need none.
    { name: "iphone-safari", use: { ...devices["iPhone 15"] }, testMatch: /engines\.spec/ },
    { name: "desktop-safari", use: { ...devices["Desktop Safari"] }, testMatch: /engines\.spec/ },
    { name: "desktop-firefox", use: { ...devices["Desktop Firefox"] }, testMatch: /engines\.spec/ },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3210",
    reuseExistingServer: true,
    timeout: 120_000,
    // every test shares one connection, so the per-connection limit is raised for the run
    env: { DATA_DIR: "./data/e2e", RATE_IP_HOUR: "100000" },
  },
});

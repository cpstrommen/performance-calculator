import { defineConfig, devices } from "@playwright/test";

const base = process.env.STATIC_MOUNT_PATH || "/";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:4173${base}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: "python3 scripts/static_preview.py",
    url: `http://127.0.0.1:4173${base}`,
    reuseExistingServer: false,
  },
});

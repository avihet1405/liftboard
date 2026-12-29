import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests", testMatch: "*.e2e.ts", fullyParallel: true, reporter: "list", timeout: 40_000, workers: 3,
  use: { baseURL: "http://localhost:4179", trace: "retain-on-failure" },
  webServer: { command: "npm run build && npm run preview", port: 4179, reuseExistingServer: false },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
});

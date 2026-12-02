import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./integration",
  outputDir: "test-results/live",
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5190",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm run dev -- --port 5190",
    url: "http://127.0.0.1:5190",
    reuseExistingServer: false,
    env: { ECHO_API_PROXY_TARGET: "http://127.0.0.1:8199" },
  },
});

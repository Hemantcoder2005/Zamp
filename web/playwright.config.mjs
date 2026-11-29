import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.mjs",
  fullyParallel: false,
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  reporter: [
    ["list"],
    [
      "html",
      {
        outputFolder:
          process.env.PLAYWRIGHT_REPORT || "/tmp/invoice-playwright-report",
        open: "never",
      },
    ],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    headless: true,
    ...(process.env.CHROME_PATH
      ? {
          launchOptions: {
            executablePath: process.env.CHROME_PATH,
            args: ["--no-sandbox"],
          },
        }
      : {}),
  },
});

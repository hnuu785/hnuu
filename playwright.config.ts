import { defineConfig, devices } from "@playwright/test";

const localURL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: process.env.BASE_URL || localURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 800 } },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm run dev --workspace=@hnuu/web -- --hostname 127.0.0.1 --port 3000",
        url: localURL,
        reuseExistingServer: !process.env.CI,
      },
});

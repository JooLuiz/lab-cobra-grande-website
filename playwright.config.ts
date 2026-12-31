import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://localhost:4173";

const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

export default defineConfig({
  testDir: "visual",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: BASE_URL },
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: VIEWPORTS.map((viewport) => ({
    name: `chromium-${viewport.width}`,
    use: { ...devices["Desktop Chrome"], viewport },
  })),
});

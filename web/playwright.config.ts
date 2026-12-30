import { defineConfig } from "@playwright/test";

const PORT = 4391;

// Gates A6 and A7 run on the built page: `npm run build` first. 1.62.1 of Playwright is pinned
// because it uses a browser that is already on the build machine.
export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  workers: 2,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    viewport: { width: 1440, height: 900 },
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: { args: ["--use-angle=metal", "--ignore-gpu-blocklist"] },
    channel: "chromium",
  },
  webServer: {
    command: `npx vite preview --port ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
  },
});

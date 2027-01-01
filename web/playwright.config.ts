import { defineConfig } from "@playwright/test";

// Not the port of `npm start`, so that a page someone is looking at stays there.
const PORT = Number(process.env.TEST_PORT ?? 4392);
/** For gate B11: the same built site, two folders deep. */
const DEEP_PORT = PORT + 1;
const DEEP = `http://localhost:${DEEP_PORT}/two/folders/`;

const WIDE = { width: 1440, height: 900 };
const LOW = { width: 1280, height: 640 };
const TALL = { width: 390, height: 844 };

// The gates run on the built page: `npm run build` first. 1.62.1 of Playwright is pinned because it
// uses a browser that is already on the build machine.
export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  // The build machine is shared. Nothing here measures time but b9 and b12, which need one anyway.
  workers: 1,
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    deviceScaleFactor: 2,
    // Nothing here takes as long: a control that is not there is a fault, and shows at once.
    actionTimeout: 10_000,
    timezoneId: "Europe/Madrid",
    // A test that watches something play or fly turns this off.
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: { args: ["--use-angle=metal", "--ignore-gpu-blocklist"] },
    channel: "chromium",
  },
  projects: [
    { name: "wide", use: { viewport: WIDE }, testIgnore: /b9/ },
    { name: "low", use: { viewport: LOW }, testMatch: /b6/ },
    { name: "phone", use: { viewport: TALL }, testMatch: /b6/ },
    { name: "deep-wide", use: { baseURL: DEEP, viewport: WIDE }, testMatch: /b6|a7/ },
    { name: "deep-low", use: { baseURL: DEEP, viewport: LOW }, testMatch: /b6/ },
    { name: "deep-phone", use: { baseURL: DEEP, viewport: TALL }, testMatch: /b6/ },
  ],
  webServer: [
    {
      // Vite allows one preview to a project unless told otherwise, and `npm start` may be running.
      command: `npx vite preview --port ${PORT} --strictPort --bypass-lock`,
      port: PORT,
      reuseExistingServer: false,
    },
    { command: `node tests/deep.mjs ${DEEP_PORT}`, url: DEEP, reuseExistingServer: false },
  ],
});

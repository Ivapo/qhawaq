import { defineConfig } from "@playwright/test";

import gates from "./playwright.config.ts";

// Gate B9 measures time. It needs a shown window in front, a screen at 60 Hz that the window fits on,
// and nothing else running: `npm run test:speed`.
const { projects: _, webServer, ...rest } = gates;
export default defineConfig({
  ...rest,
  testMatch: /b9/,
  timeout: 300_000,
  fullyParallel: false,
  webServer: (webServer as object[])[0] as typeof webServer,
  use: {
    ...rest.use,
    headless: false,
    contextOptions: { reducedMotion: "no-preference" },
    launchOptions: {
      args: [...rest.use!.launchOptions!.args!, "--window-position=0,0", "--disable-backgrounding-occluded-windows"],
    },
  },
});

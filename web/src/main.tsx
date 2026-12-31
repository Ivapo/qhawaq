import "./page.css";

import { createRoot } from "react-dom/client";

import { startWorker } from "./ask";
import { loadEngine } from "./engine";
import { Live } from "./live";
import { loadOrbits } from "./orbits";
import { Page } from "./Page";
import { loadWorld } from "./places";

const root = createRoot(document.getElementById("root")!);

try {
  const [{ module, constants }, world] = await Promise.all([
    loadEngine(),
    loadWorld(),
    // The map writes names on its canvas, which does not wait for a typeface.
    document.fonts.load("400 14px B612"),
    document.fonts.load("700 14px B612"),
  ]);
  // Outside React on purpose: one load of the page asks CelesTrak at most once.
  const orbits = await loadOrbits(constants.refetch_after.value);
  const satellites = JSON.parse(orbits.engine.names()) as string[];
  const ask = startWorker(module, orbits.text, constants);
  root.render(<Page live={new Live(orbits, world, constants, satellites, ask)} />);
} catch (error) {
  root.render(
    <p className="loading">
      The page could not start: {String(error)}. It needs a browser with WebAssembly.
    </p>,
  );
}

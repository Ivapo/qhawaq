import "./style.css";

import { createRoot } from "react-dom/client";

import { App } from "./App";
import { loadEngine } from "./engine";
import { loadOrbits } from "./orbits";

const root = createRoot(document.getElementById("root")!);

try {
  const constants = await loadEngine();
  // Outside React on purpose: one load of the page asks CelesTrak at most once.
  const orbits = await loadOrbits(constants.refetch_after.value);
  root.render(<App constants={constants} orbits={orbits} />);
} catch (error) {
  root.render(
    <p className="loading">
      The page could not start: {String(error)}. It needs a browser with WebAssembly and WebGL.
    </p>,
  );
}

import { Moon, Sun, Tag } from "./icons";
import { type Live, useLive } from "./live";
import { position } from "./places";
import { under } from "./projection";

export function Footer({ live }: { live: Live }) {
  const theme = useLive(live, (l) => l.theme);
  const names = useLive(live, (l) => l.cityNames);
  const about = useLive(live, (l) => l.panel === "about");
  const pointer = useLive(live, ({ pointer, size, view }) => {
    const at = pointer && under(size, view, pointer.x, pointer.y);
    return at ? position(at[0], at[1], 1) : "";
  });
  return (
    <footer>
      <span>{live.satellites.length} satellites</span>
      <span className="pointer">{pointer}</span>
      <button
        type="button"
        className="switch"
        aria-label="City names"
        title="City names"
        aria-pressed={names}
        onClick={() => live.setCityNames(!names)}
      >
        <Tag on={names} />
      </button>
      <button
        type="button"
        className="switch"
        aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
        title={theme === "dark" ? "Light theme" : "Dark theme"}
        onClick={() => live.setTheme(theme === "dark" ? "light" : "dark")}
      >
        {theme === "dark" ? <Sun /> : <Moon />}
      </button>
      <button
        type="button"
        className="name"
        aria-label="Qhawaq: sources and checks"
        aria-expanded={about}
        onClick={(e) => {
          e.currentTarget.focus(); // Safari does not.
          live.toggle("about");
        }}
      >
        Qhawaq
      </button>
    </footer>
  );
}

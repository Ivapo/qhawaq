// What a hand does on the map: drag, pinch, scroll and click.

export interface Hands {
  pan(dx: number, dy: number): void;
  zoomAt(factor: number, x: number, y: number): void;
  /** The pointer is over the map, or has left it. */
  point(at: { x: number; y: number } | null): void;
  click(x: number, y: number): void;
}

/** Farther than this, in pixels, a press is a drag. */
const STILL = 4;
/** One notch of a mouse wheel makes the scale 1.22 times larger or smaller. */
const NOTCH = 0.2;

export function listen(canvas: HTMLCanvasElement, hands: Hands): () => void {
  const down = new Map<number, { x: number; y: number }>();
  let dragged = false;
  let spread = 0;
  const stop = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(
    type: K,
    react: (event: HTMLElementEventMap[K]) => void,
  ) => canvas.addEventListener(type, react, { signal: stop.signal, passive: false });

  on("pointerdown", (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    down.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (down.size === 1) dragged = false;
    spread = 0;
  });

  on("pointermove", (e) => {
    const to = { x: e.offsetX, y: e.offsetY };
    const from = down.get(e.pointerId);
    if (e.pointerType === "mouse") hands.point(to);
    if (!from) return;
    if (down.size === 1) {
      // Until it is a drag the start is kept, so that no pixel of it is lost.
      dragged ||= Math.hypot(to.x - from.x, to.y - from.y) > STILL;
      if (!dragged) return;
      down.set(e.pointerId, to);
      hands.pan(to.x - from.x, to.y - from.y);
    } else if (down.size === 2) {
      down.set(e.pointerId, to);
      const [a, b] = [...down.values()];
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread > 0) hands.zoomAt(apart / spread, (a.x + b.x) / 2, (a.y + b.y) / 2);
      spread = apart;
      dragged = true;
    }
  });

  const up = (e: PointerEvent, click: boolean) => {
    const alone = down.size === 1;
    if (!down.delete(e.pointerId)) return;
    spread = 0;
    if (click && alone && !dragged) hands.click(e.offsetX, e.offsetY);
  };
  on("pointerup", (e) => up(e, true));
  on("pointercancel", (e) => up(e, false));
  on("pointerleave", () => hands.point(null));

  on("wheel", (e) => {
    e.preventDefault();
    // A pinch on a trackpad arrives as a wheel with Ctrl.
    if (e.ctrlKey) return hands.zoomAt(Math.exp(-0.012 * e.deltaY), e.offsetX, e.offsetY);
    // Two fingers on a trackpad: the older field is three times the distance. A mouse counts its
    // notches there, 120 to one, and how far each goes depends on the system and the screen.
    const { wheelDeltaX, wheelDeltaY } = e as WheelEvent & { wheelDeltaX: number; wheelDeltaY: number };
    const fingers = Math.abs(wheelDeltaY + 3 * e.deltaY) < 1 && Math.abs(wheelDeltaX + 3 * e.deltaX) < 1;
    if (fingers) hands.pan(-e.deltaX, -e.deltaY);
    else hands.zoomAt(Math.exp((NOTCH * wheelDeltaY) / 120), e.offsetX, e.offsetY);
  });

  return () => stop.abort();
}

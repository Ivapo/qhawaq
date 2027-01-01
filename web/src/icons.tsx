// The page's small pictures, drawn in the colour of the text around them.

import type { ReactNode } from "react";

function Icon({ size = 14, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const Sun = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="8" cy="8" r="2.8" />
    <path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9" />
  </Icon>
);

export const Moon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M13.5 10A6 6 0 0 1 6 2.5 6 6 0 1 0 13.5 10z" />
  </Icon>
);

export const ClockFace = () => (
  <Icon size={13}>
    <circle cx="8" cy="8" r="6.3" />
    <path d="M8 4.5V8l2.5 1.5" />
  </Icon>
);

/** A name tag, filled and with a line of writing while the names are on. */
export const Tag = ({ on }: { on: boolean }) => (
  <Icon size={16}>
    <path d="M1 3.5h9l5 4.5-5 4.5H1z" fill={on ? "currentColor" : "none"} />
    {on ? <path d="M3.8 8h5" stroke="var(--footer)" /> : <path d="M2 14.5 14 1.5" />}
  </Icon>
);

export const Whole = () => (
  <Icon size={16}>
    <path d="M2 5.5V2.5h3.5M10.5 2.5H14v3M14 10.5v3h-3.5M5.5 13.5H2v-3" />
  </Icon>
);

export const Pause = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
    <path d="M2 1h3v10H2zM7 1h3v10H7z" />
  </svg>
);

export const Play = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
    <path d="M2.5 1 11 6l-8.5 5z" />
  </svg>
);

export const Cross = () => (
  <Icon size={14}>
    <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
  </Icon>
);

export const Back = () => (
  <Icon size={14}>
    <path d="M10.5 3 5.5 8l5 5" />
  </Icon>
);

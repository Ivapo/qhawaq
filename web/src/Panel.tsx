// What every panel is made of: the box, its parts, and a short name with a short value.

import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

import type { Sourced } from "./engine";
import { Back, Cross } from "./icons";
import type { Live } from "./live";

interface Props {
  live: Live;
  title: string;
  children: ReactNode;
  /** The last line. It stays in sight while the facts above it scroll. */
  foot?: string;
  /** Back to the first page. Only a page behind it has this. */
  back?: () => void;
  /** What takes the focus: the facts. */
  facts?: RefObject<HTMLDivElement | null>;
}

/** It takes the focus when it opens, and gives it back when it is closed from within. */
export function Panel({ live, title, children, foot, back, facts: given }: Props) {
  const box = useRef<HTMLElement>(null);
  const own = useRef<HTMLDivElement>(null);
  const facts = given ?? own;
  const id = useId();

  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    facts.current!.focus({ preventScroll: true });
  }, [facts]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function close() {
    const { activeElement: active } = document;
    const here = active === document.body || box.current!.contains(active);
    // At once, because on a phone what opened it is out of reach while the panel is there.
    flushSync(() => live.closePanel());
    if (!here) return;
    if (opener.current !== document.body) opener.current?.focus({ preventScroll: true });
    if (document.activeElement !== document.body) return;
    // What opened it is gone.
    document.querySelector<HTMLElement>(".card input")!.focus({ preventScroll: true });
  }

  return (
    <section className="panel glass" ref={box} aria-labelledby={id}>
      <div className="head">
        {back && (
          <button type="button" className="back" aria-label="Back to Details" onClick={back}>
            <Back />
          </button>
        )}
        <h2 id={id}>{title}</h2>
        <button type="button" className="cross" aria-label="Close" onClick={close}>
          <Cross />
        </button>
      </div>
      {/* Another page begins at its top. */}
      <div className="facts" key={title} ref={facts} tabIndex={-1}>
        {children}
      </div>
      {foot && <p className="foot">{foot}</p>}
    </section>
  );
}

export function Part({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h3>{title}</h3>}
      <dl>{children}</dl>
    </section>
  );
}

/** A short name and a short value. With `page` the name leads to what explains it. `from` are the
 * constants that the value shows: an assumed one is marked. */
export function Fact(props: { name: string; value: ReactNode; page?: string; from?: Sourced[] }) {
  const { name, value, page, from = [] } = props;
  return (
    <div className="fact">
      <dt>{page ? <Explained by={page}>{name}</Explained> : name}</dt>
      <dd>
        {value}
        <Assumed of={from} />
      </dd>
    </div>
  );
}

export const Explained = ({ by, children }: { by: string; children: ReactNode }) => (
  <a className="explained" href={by} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Stands beside a value if one of its constants, or a part of one, is assumed. */
export const Assumed = ({ of }: { of: Sourced[] }) =>
  of.some((c) => c.origin.kind === "assumed" || c.assumed_part !== null) && (
    <>
      {" "}
      <span className="assumed">assumed</span>
    </>
  );

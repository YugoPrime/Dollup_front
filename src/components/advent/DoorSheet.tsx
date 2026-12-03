"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Door } from "@/lib/advent";
import { trackAdventDoor } from "@/lib/analytics";
import { lockBodyScroll } from "@/lib/scroll-lock";

type Thumb = { title: string; thumbnail: string; href: string };

/** Matches the adv-closing animations in globals.css. */
const CLOSE_MS = 260;
const DAY_MS = 24 * 60 * 60 * 1000;

function formatEndsIn(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  return h > 0 ? `${h}h ${totalMin % 60}m` : `${totalMin}m`;
}

/** Order in which the panel's lines rise in. */
function step(i: number): CSSProperties {
  return { "--adv-i": i } as CSSProperties;
}

/** CSS-only wrapped gift, used for the adult-only door (no product imagery). */
function WrappedGift() {
  return (
    <div aria-hidden="true" style={step(3)} className="adv-st relative mx-auto mt-5 h-28 w-28">
      <span className="absolute inset-x-0 bottom-0 top-8 rounded-xl bg-blush-200" />
      <span className="absolute inset-x-0 top-5 h-5 rounded-md bg-blush-100 shadow-sm" />
      <span className="absolute bottom-0 left-1/2 top-5 w-4 -translate-x-1/2 bg-coral-500" />
      <span className="absolute left-1/2 top-0 h-[22px] w-12 -translate-x-1/2">
        <i className="absolute left-0 top-0 h-5 w-5 -rotate-[20deg] rounded-[50%_0_50%_50%] border-4 border-coral-500" />
        <i className="absolute right-0 top-0 h-5 w-5 rotate-[20deg] rounded-[0_50%_50%_50%] border-4 border-coral-500" />
        <b className="absolute left-[18px] top-[7px] h-2.5 w-2.5 rounded-[3px] bg-coral-700" />
      </span>
      <span className="absolute -right-3 top-8 text-[12px] leading-none text-gold">★</span>
      <span className="absolute -left-3 bottom-6 text-[9px] leading-none text-gold">★</span>
    </div>
  );
}

export function DoorSheet({
  door,
  thumbs,
  endsInMs,
  onClose,
}: {
  door: Door;
  thumbs: Thumb[];
  /** Time left on today's offer, or null when the door has no midnight deadline to show. */
  endsInMs: number | null;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<() => void>(onClose);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [closing, setClosing] = useState(false);

  // Slide the panel away first, then let the calendar unmount it.
  function requestClose() {
    if (closeTimer.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimer.current = setTimeout(onClose, CLOSE_MS);
  }

  useEffect(() => {
    closeRef.current = requestClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const unlockScroll = lockBodyScroll();
    panelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const f = panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (closeTimer.current) clearTimeout(closeTimer.current);
      unlockScroll();
      opener?.focus();
    };
  }, []);

  const showGift = door.kind === "gift" && door.gift?.adultOnly;
  const dayGone = endsInMs === null ? 0 : Math.min(100, Math.max(0, Math.round((1 - endsInMs / DAY_MS) * 100)));

  return createPortal(
    <div
      className={`fixed inset-0 z-[210] flex items-end justify-center sm:items-center ${closing ? "adv-closing" : ""}`}
      role="presentation"
    >
      <div className="adv-backdrop absolute inset-0 bg-ink/60" onClick={requestClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="advent-sheet-title"
        tabIndex={-1}
        className="adv-sheet relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-cream px-5 pb-6 pt-6 outline-none sm:rounded-3xl sm:pt-5"
      >
        <span aria-hidden="true" className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-blush-400 sm:hidden" />
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full text-xl text-ink hover:bg-blush-100"
        >
          <span aria-hidden="true">×</span>
        </button>

        <p style={step(0)} className="adv-st pr-10 text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft">
          Door {door.day} · today only
        </p>
        <h2
          id="advent-sheet-title"
          style={step(1)}
          className="adv-st mt-2 font-display text-[1.7rem] font-medium leading-[1.08] tracking-tight text-ink"
        >
          <em className="italic text-coral-700">{door.label}</em>
        </h2>
        <p style={step(2)} className="adv-st mt-2 text-sm leading-snug text-ink-soft">
          {door.detail}
        </p>

        {showGift ? (
          <WrappedGift />
        ) : thumbs.length > 0 ? (
          <ul style={step(3)} className="adv-st mt-4 grid grid-cols-3 gap-2">
            {thumbs.map((t) => (
              <li key={t.href + t.thumbnail}>
                <Link href={t.href} className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-blush-100">
                  <Image src={t.thumbnail} alt={t.title} fill sizes="120px" className="object-cover" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        <Link
          href={door.href}
          onClick={() => trackAdventDoor("cta", door.day)}
          style={step(4)}
          className="adv-st mt-5 flex min-h-11 w-full items-center justify-center rounded-full bg-coral-500 px-5 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-coral-700"
        >
          Shop today&apos;s door
        </Link>
        {endsInMs !== null && (
          <p style={step(5)} className="adv-st mt-3 flex items-center gap-2.5 text-[12.5px] text-ink-soft">
            <span>
              Ends in <span className="font-semibold text-ink">{formatEndsIn(endsInMs)}</span>
            </span>
            <span aria-hidden="true" className="h-0.5 flex-1 overflow-hidden rounded-full bg-blush-200">
              <span className="block h-full bg-gold" style={{ width: `${dayGone}%` }} />
            </span>
            <span>midnight</span>
          </p>
        )}
        <p className="mt-3 text-center text-xs text-ink-soft">Website orders only, not Instagram DMs.</p>
      </div>
    </div>,
    document.body,
  );
}

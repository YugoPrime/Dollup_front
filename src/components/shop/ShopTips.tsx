"use client";

// /shop help bubbles (look B, picked by Rahvi 5 Dec 2026). Most DMs ask the
// price and the sizes of a piece seen on Instagram, so a shopper's first two
// visits to /shop point at (1) the search: type the code from the post, and
// (2) the filters: size and colour. The page stays usable: no dimming, a soft
// gold ring on the control, one small bubble. Rules live in lib/shop-tips.ts.

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { isPreorderHost } from "@/lib/host";
import {
  SHOP_TIPS_SESSION_KEY,
  SHOP_TIPS_STORAGE_KEY,
  anchorInView,
  applyTipAction,
  firstTipToShow,
  learnFromUrl,
  markOpened,
  parseShopTipsState,
  placeBubble,
  serializeShopTipsState,
  tipAfter,
  type Box,
  type Placement,
  type ShopTip,
  type ShopTipAction,
  type ShopTipsState,
} from "@/lib/shop-tips";

const OPEN_DELAY_MS = 1500; // let the page settle first
const RETRY_MS = 1000; // wait out the cookie card, a popup or the bag
const MAX_TRIES = 20;
const FOLLOW_MS = 600; // keep following after a scroll (the phone header slides in 220 ms)
const POLL_MS = 500; // a window opened or closed, the layout moved
const TAP_SLOP = 10; // px a finger may move and still count as a tap, not a scroll
const RING_PAD = 4;
const RING_SHADOW =
  "0 0 0 2px var(--color-champagne-gold), 0 0 0 7px rgba(212,180,122,.28), 0 0 0 13px rgba(212,180,122,.12)";
const GOLD_LINE = "1px solid var(--color-champagne-gold)";
const BUTTON =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-ink px-[18px] font-sans text-[11.5px] font-bold uppercase tracking-[0.14em] text-white active:scale-[0.98]";

type Anchor = { tip: ShopTip; el: HTMLElement; box: HTMLElement | null };

function readState(): ShopTipsState {
  try {
    return parseShopTipsState(window.localStorage.getItem(SHOP_TIPS_STORAGE_KEY));
  } catch {
    return parseShopTipsState(null);
  }
}

function saveState(state: ShopTipsState) {
  try {
    window.localStorage.setItem(SHOP_TIPS_STORAGE_KEY, serializeShopTipsState(state));
  } catch {
    // Private mode or full storage: the tips just can't remember.
  }
}

function act(action: ShopTipAction): ShopTipsState {
  const next = applyTipAction(readState(), action);
  saveState(next);
  return next;
}

// Without storage there is no way to count visits: treat this one as used.
function sessionAlreadyShown(): boolean {
  try {
    return window.sessionStorage.getItem(SHOP_TIPS_SESSION_KEY) === "1";
  } catch {
    return true;
  }
}

function markSessionShown() {
  try {
    window.sessionStorage.setItem(SHOP_TIPS_SESSION_KEY, "1");
  } catch {
    // See sessionAlreadyShown.
  }
}

// Same rule as the sale popup (SalePopup.tsx): never over a window (bag,
// search, menu, filter sheet, quick add, sale popup), the cookie card or the
// 18+ check.
function blocked(): boolean {
  if (document.querySelector("[data-after-dark]")) return true;
  if (document.querySelector('[aria-modal="true"], [data-focus-trap-fallback]')) return true;
  const card = document.querySelector("[data-consent-card]");
  return card !== null && card.getClientRects().length > 0;
}

const isDesktop = () => window.matchMedia("(min-width: 768px)").matches;

// The phone and desktop versions of a control both carry the marker; only
// the one on display counts.
function findAnchor(tip: ShopTip): Anchor | null {
  const kind = tip === 1 ? "search" : "filters";
  const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-shop-tip="${kind}"]`)).find(
    (e) => e.getClientRects().length > 0,
  );
  return el ? { tip, el, box: scrollBox(el) } : null;
}

// The desktop sidebar scrolls its own list (Size sits under the long category list).
function scrollBox(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

// On screen, inside the sidebar's visible list, and nothing covers it: past the
// grid the Filters bar drops only partly off screen, under the bottom tab bar,
// and the pinned desktop header covers the top of the sidebar once scrolled.
function inView(a: Anchor): boolean {
  const r = a.el.getBoundingClientRect();
  const clip = a.box?.getBoundingClientRect();
  const onScreen = anchorInView(
    r,
    { width: window.innerWidth, height: window.innerHeight },
    clip ? { top: clip.top, bottom: clip.bottom } : undefined,
  );
  if (!onScreen) return false;
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 12));
  return hit !== null && a.el.contains(hit);
}

// The pinned site header (desktop; on phones it slides away).
function headerBottom(): number {
  const header = document.querySelector("header.sticky");
  return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
}

// Scrolls only the sidebar's own list, never the page, so the group's heading
// sits near the top of the part of the sidebar on screen, below the header.
function revealInSidebar(a: Anchor) {
  if (!a.box) return;
  const r = a.el.getBoundingClientRect();
  const b = a.box.getBoundingClientRect();
  const top = Math.max(b.top, headerBottom());
  const bottom = Math.min(b.bottom, window.innerHeight);
  if (r.top >= top + 8 && r.top + Math.min(r.height, 120) <= bottom) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  a.box.scrollTo({ top: a.box.scrollTop + r.top - (top + 16), behavior: reduce ? "auto" : "smooth" });
}

// The tail is a small cream square turned 45°, with the gold edge on the two
// sides that point at the control.
function placeTail(tail: HTMLElement, placement: Placement, at: number) {
  const s = tail.style;
  s.top = s.bottom = s.left = "";
  s.borderTop = s.borderRight = s.borderBottom = s.borderLeft = "0";
  if (placement === "right") {
    s.left = "-8px";
    s.top = `${at - 7}px`;
    s.borderLeft = s.borderBottom = GOLD_LINE;
    return;
  }
  s.left = `${at - 7}px`;
  if (placement === "below") {
    s.top = "-8px";
    s.borderLeft = s.borderTop = GOLD_LINE;
  } else {
    s.bottom = "-8px";
    s.borderRight = s.borderBottom = GOLD_LINE;
  }
}

// A circle around an icon, a pill around a button or a sidebar group.
function placeRing(ring: HTMLElement, r: Box) {
  const s = ring.style;
  if (r.width < 60) {
    const size = Math.max(r.width, r.height) + RING_PAD * 2;
    s.left = `${r.left + r.width / 2 - size / 2}px`;
    s.top = `${r.top + r.height / 2 - size / 2}px`;
    s.width = s.height = `${size}px`;
    s.borderRadius = "999px";
  } else {
    s.left = `${r.left - RING_PAD}px`;
    s.top = `${r.top - RING_PAD}px`;
    s.width = `${r.width + RING_PAD * 2}px`;
    s.height = `${r.height + RING_PAD * 2}px`;
    s.borderRadius = `${Math.min(28, r.height / 2 + RING_PAD)}px`;
  }
}

export function ShopTips({
  exampleCode,
  hasQuery,
  hasSizeOrColor,
  hasProducts,
}: {
  /** Newest in-stock code ("IS2573"), or null to leave the example out. */
  exampleCode: string | null;
  /** This page is a search (?q=). */
  hasQuery: boolean;
  /** This page is filtered by size or colour. */
  hasSizeOrColor: boolean;
  hasProducts: boolean;
}) {
  const [tip, setTip] = useState<ShopTip | null>(null);
  // Tip 1 leads on to tip 2 in this visit: show the dots and "Next tip".
  const [pair, setPair] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<Anchor | null>(null);
  const shownRef = useRef(false);
  const id = useId();

  // Learn from the URL (she searched or filtered on her own), then open the
  // first tip she still needs once nothing covers the page.
  useEffect(() => {
    if (isPreorderHost(window.location.host)) return;
    saveState(learnFromUrl(readState(), { hasQuery, hasSizeOrColor }));
    if (!hasProducts) return;
    let tries = 0;
    let timer = window.setTimeout(function attempt() {
      const state = readState();
      const first = firstTipToShow(state, { sessionAlreadyShown: sessionAlreadyShown(), hasQuery });
      if (first === null) return;
      const anchor = blocked() ? null : findAnchor(first);
      if (anchor && first === 2 && isDesktop()) revealInSidebar(anchor);
      if (!anchor || !inView(anchor)) {
        if (++tries < MAX_TRIES) timer = window.setTimeout(attempt, RETRY_MS);
        return;
      }
      markSessionShown();
      saveState(markOpened(state));
      anchorRef.current = anchor;
      setDesktop(isDesktop());
      // No "Next tip" on a desktop page without Size or Color filters.
      setPair(first === 1 && tipAfter(state, 1) === 2 && findAnchor(2) !== null);
      setTip(first);
    }, OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasQuery, hasSizeOrColor, hasProducts]);

  // While open, follow the control: after a scroll or a resize, and on a slow
  // poll for windows opening or closing. Hidden (not closed) while the control
  // is off screen or something covers the page.
  useEffect(() => {
    if (tip === null) return;
    const bubble = bubbleRef.current;
    const tail = tailRef.current;
    const ring = ringRef.current;
    if (!bubble || !tail || !ring) return;

    const hide = () => {
      shownRef.current = false;
      bubble.style.visibility = "hidden";
      bubble.style.opacity = "0";
      bubble.style.transform = "translateY(6px)";
      ring.style.visibility = "hidden";
    };

    // blocked() searches the whole page, so it runs on the slow poll, not on
    // every scroll frame.
    let covered = blocked();

    const layout = () => {
      let a = anchorRef.current;
      if (!a || a.tip !== tip || !a.el.isConnected || a.el.getClientRects().length === 0) {
        a = findAnchor(tip);
        anchorRef.current = a;
      }
      if (covered || !a || !inView(a)) return hide();
      const r = a.el.getBoundingClientRect();
      const vw = window.innerWidth;
      const wide = isDesktop();
      const placement: Placement = tip === 1 ? "below" : wide ? "right" : "above";
      const width = Math.min(wide ? 320 : 300, vw - 32);
      bubble.style.width = `${width}px`;
      const pos = placeBubble(
        r,
        { width, height: bubble.offsetHeight },
        { width: vw, height: window.innerHeight },
        placement,
      );
      bubble.style.top = `${pos.top}px`;
      bubble.style.left = `${pos.left}px`;
      placeTail(tail, placement, pos.tail);
      placeRing(ring, r);
      ring.style.visibility = "visible";
      bubble.style.visibility = "visible";
      bubble.style.opacity = "1";
      bubble.style.transform = "translateY(0)";
      shownRef.current = true;
    };

    let raf = 0;
    let until = 0;
    const frame = () => {
      raf = 0;
      layout();
      if (performance.now() < until) raf = window.requestAnimationFrame(frame);
    };
    const follow = () => {
      until = performance.now() + FOLLOW_MS;
      if (!raf) raf = window.requestAnimationFrame(frame);
    };
    // A tap anywhere else closes the tip for this visit; a scroll or a drag
    // doesn't. Pointer events, because iPhone Safari sends no click for a tap
    // on plain text. Taps on the cookie banner don't count: "Accept" is most
    // first visitors' first tap.
    const ignored = (t: EventTarget | null) =>
      t instanceof Element && (bubble.contains(t) || t.closest("[data-consent-banner]") !== null);
    let down: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down =
        shownRef.current && e.isPrimary && e.button === 0 && !ignored(e.target)
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : null;
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || e.pointerId !== d.id || !shownRef.current || ignored(e.target)) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) return;
      setTip(null);
    };
    const onCancel = () => {
      down = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !shownRef.current) return;
      act("dismiss");
      setTip(null);
    };

    follow();
    const poll = window.setInterval(() => {
      covered = blocked();
      layout();
    }, POLL_MS);
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow, { passive: true });
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onCancel, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(poll);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onCancel, true);
      document.removeEventListener("keydown", onKey);
      // Tip 1 → tip 2 reuses the bubble: fade it in again at its new place.
      hide();
    };
  }, [tip]);

  if (tip === null) return null;

  const close = () => setTip(null);
  const dismiss = () => {
    act("dismiss");
    close();
  };
  const nextTip = () => {
    const next = tipAfter(act("search-known"), 1);
    const anchor = next === null ? null : findAnchor(next);
    if (next === null || !anchor) return close();
    if (isDesktop()) revealInSidebar(anchor);
    anchorRef.current = anchor;
    setDesktop(isDesktop());
    setTip(next);
  };
  const searchNow = () => {
    act("search-known");
    const anchor = findAnchor(1);
    close();
    if (!anchor) return;
    // Desktop: the box is right there. Phone: the icon opens the search window.
    if (anchor.el instanceof HTMLFormElement) anchor.el.querySelector("input")?.focus();
    else anchor.el.click();
  };
  const gotIt = () => {
    act("filters-known");
    close();
  };

  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const accent = (text: string) => (
    <em className="not-italic text-coral-450" style={{ fontStyle: "italic" }}>
      {text}
    </em>
  );

  return createPortal(
    <>
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed z-[104] animate-pulse motion-reduce:animate-none"
        style={{ visibility: "hidden", boxShadow: RING_SHADOW }}
      />
      <div
        ref={bubbleRef}
        role="dialog"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="fixed z-[105] rounded-[18px] border border-champagne-gold bg-cream-50 px-4 pb-3.5 pt-4 font-sans text-ink-soft shadow-[0_14px_34px_rgba(26,18,18,0.18),0_2px_6px_rgba(26,18,18,0.06)] transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
        style={{ top: 0, left: 0, visibility: "hidden", opacity: 0, transform: "translateY(6px)" }}
      >
        <span ref={tailRef} aria-hidden="true" className="absolute h-3.5 w-3.5 rotate-45 bg-cream-50" />
        {tip === 1 ? (
          <>
            <p id={titleId} className="mb-1.5 mr-[34px] font-display text-[21px] leading-[1.15] text-ink">
              Seen it on {accent("Instagram?")}
            </p>
            <p id={bodyId} className="text-[14px] leading-[1.45]">
              Search the code from the post
              {exampleCode ? (
                <>
                  , like{" "}
                  <span className="inline-block rounded-md border border-blush-400 bg-blush-300 px-1.5 font-bold leading-5 tracking-[0.06em] text-ink">
                    {exampleCode}
                  </span>
                  ,
                </>
              ) : null}{" "}
              to see its price and sizes.
            </p>
          </>
        ) : (
          <>
            <p id={titleId} className="mb-1.5 mr-[34px] font-display text-[21px] leading-[1.15] text-ink">
              Your size, {accent("your colour")}
            </p>
            <p id={bodyId} className="text-[14px] leading-[1.45]">
              {desktop ? "Pick your size and colour here" : "Tap Filters and pick your size and colour"}
              : you&apos;ll only see what&apos;s in stock for you.
            </p>
          </>
        )}
        <div className="mt-3 flex items-center gap-3.5">
          {pair ? (
            <span className="flex gap-1.5" aria-hidden="true">
              <i className={`h-1.5 w-1.5 rounded-full ${tip === 1 ? "bg-ink" : "bg-blush-400"}`} />
              <i className={`h-1.5 w-1.5 rounded-full ${tip === 2 ? "bg-ink" : "bg-blush-400"}`} />
            </span>
          ) : null}
          <span className="flex-1" />
          {tip === 1 ? (
            <>
              {pair ? (
                <button
                  type="button"
                  onClick={nextTip}
                  className="min-h-10 px-0.5 font-sans text-[13px] font-semibold text-ink-soft underline underline-offset-[3px]"
                >
                  Next tip
                </button>
              ) : null}
              <button type="button" onClick={searchNow} className={BUTTON}>
                <Search size={16} strokeWidth={1.8} aria-hidden="true" />
                Search
              </button>
            </>
          ) : (
            <button type="button" onClick={gotIt} className={BUTTON}>
              Got it
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close tip"
          className="absolute right-1.5 top-1.5 grid h-10 w-10 place-items-center rounded-full text-ink-muted transition hover:text-ink"
        >
          <X size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </>,
    document.body,
  );
}

"use client";

import Link from "next/link";
import { ADVENT, happyHourState, msUntilNextDoor, todaysDoor } from "@/lib/advent";
import type { HappyHourState } from "@/lib/advent";
import { useAdventNow } from "./useAdventNow";

const STATE_LINE: Record<HappyHourState, string> = {
  later: "Tonight 8–10pm",
  live: "Live until 10pm",
  over: "Over, see you at midnight",
};

function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  return `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
}

const SATIN_STOPS =
  "var(--color-coral-700) 0%, var(--color-coral-500) 26%, var(--color-coral-450) 50%, var(--color-coral-500) 74%, var(--color-coral-700) 100%";
/** Satin sheen across a ribbon's width: `DOWN` for the vertical ribbon, `ACROSS` for the horizontal one. */
const SATIN_DOWN = { backgroundImage: `linear-gradient(90deg, ${SATIN_STOPS})` };
const SATIN_ACROSS = { backgroundImage: `linear-gradient(180deg, ${SATIN_STOPS})` };

function Sparkle({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={`fill-gold ${className}`}>
      <path d="M6 0 7.1 4.9 12 6 7.1 7.1 6 12 4.9 7.1 0 6 4.9 4.9Z" />
    </svg>
  );
}

/** Tied bow. The knot sits at 50% across, 34.5% down, so `top` = crossing minus 34.5% of the height. */
function Bow({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 58"
      className={`absolute z-[3] overflow-visible drop-shadow-[0_3px_4px_rgba(120,40,28,0.22)] ${className}`}
    >
      <path className="fill-coral-700" d="M37 22 23 53l8-4 4 7 8-31ZM43 22l14 31-8-4-4 7-8-31Z" />
      <path
        className="fill-coral-500"
        d="M40 20C30 3 8-1 5 12 2 26 26 31 40 20ZM40 20C50 3 72-1 75 12 78 26 54 31 40 20Z"
      />
      <path
        className="fill-coral-700"
        opacity=".5"
        d="M38 20C30 12 17 9 13 14 11 20 26 24 38 20ZM42 20C50 12 63 9 67 14 69 20 54 24 42 20Z"
      />
      <path
        className="fill-none stroke-coral-450"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity=".9"
        d="M9 10C13 5 22 5 29 9M71 10C67 5 58 5 51 9"
      />
      <rect className="fill-coral-500 stroke-coral-700" strokeWidth="1.2" x="33.5" y="12.5" width="13" height="15" rx="5" />
    </svg>
  );
}

/** Gift-wrapped "today's door" card above the homepage hero, 1 to 24 Dec. */
export function AdventHero({ initialNow }: { initialNow: number }) {
  const now = useAdventNow(initialNow);
  const door = todaysDoor(now);
  if (!door) return null;

  const hh = happyHourState(door, now);
  const ms = msUntilNextDoor(now);
  const over = hh === "over";
  const cta = over
    ? { label: "See all 24 doors", href: ADVENT.path }
    : { label: "Shop now", href: door.href };

  return (
    <section aria-label={`${ADVENT.name}, day ${door.day}`} className="mx-auto w-full max-w-7xl px-3 pt-3 sm:px-6 sm:pt-5">
      <div className="relative overflow-hidden rounded-2xl bg-blush-200">
        {/* The vertical ribbon runs the full height, over the countdown strip. Its centre is 34px (sm: 56px) from the right edge. */}
        <span
          aria-hidden="true"
          style={SATIN_DOWN}
          className="absolute inset-y-0 right-[27px] z-[1] w-3.5 sm:right-[46px] sm:w-5"
        />
        <Sparkle className="absolute right-[66px] top-[26px] z-[2] size-2.5 sm:right-[108px] sm:top-10 sm:size-[13px]" />
        <Sparkle className="absolute right-2 top-[70px] z-[2] size-[7px] sm:right-5 sm:top-[92px] sm:size-[9px]" />
        {/* Door 24 has no next door, so no strip to tie the bow on: it sits at the top instead. */}
        {ms === null && <Bow className="right-[5px] top-4 w-[58px] sm:right-4 sm:top-[26px] sm:w-20" />}

        <div className="relative z-[2] box-content max-w-xl pb-[18px] pl-4 pr-20 pt-5 sm:pb-6 sm:pl-8 sm:pr-28 sm:pt-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft">
            Advent calendar · Day {door.day} of 24
          </p>
          <h2 className="mt-2 font-display text-[1.65rem] font-medium leading-[1.05] tracking-tight text-ink sm:text-4xl">
            <em className="italic text-coral-700">{door.label}</em>
          </h2>
          {hh ? (
            <p className="mt-2 text-sm font-semibold leading-snug text-ink">
              {STATE_LINE[hh]}
              <span className="font-normal text-ink-soft"> · On website orders</span>
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm leading-snug text-ink-soft">{door.detail}</p>
              <p className="mt-1 text-sm leading-snug text-ink-soft">On website orders, until midnight</p>
            </>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href={cta.href}
              className="inline-flex min-h-11 items-center rounded-full bg-coral-500 px-5 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-coral-700"
            >
              {cta.label}
            </Link>
            {!over && (
              <Link
                href={ADVENT.path}
                className="inline-flex min-h-11 items-center text-xs font-bold uppercase tracking-[0.1em] text-ink underline underline-offset-4"
              >
                See all 24 doors →
              </Link>
            )}
          </div>
        </div>

        {ms !== null && (
          <div className="relative flex items-center gap-2 bg-cream-50/60 pb-3 pl-4 pr-20 pt-[15px] sm:pb-3.5 sm:pl-8 sm:pr-28 sm:pt-[17px]">
            {/* second ribbon along the top of the strip, bow tied where the two cross */}
            <span aria-hidden="true" style={SATIN_ACROSS} className="absolute inset-x-0 -top-[3px] h-1.5 sm:-top-1 sm:h-2" />
            <Bow className="-top-[15.5px] right-[3px] w-[62px] sm:-top-[21px] sm:right-[14px] sm:w-[84px]" />
            <Sparkle className="size-3 flex-none" />
            <p className="text-sm text-ink-soft">
              Door {door.day + 1} opens in <span className="font-semibold text-ink">{formatCountdown(ms)}</span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

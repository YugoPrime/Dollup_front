"use client";

import { useAdventNow } from "@/components/advent/useAdventNow";
import {
  breakNoticeActive,
  DELIVERY_RESUMES_LABEL,
  FREE_POSTAGE_UNTIL_LABEL,
  freePostageActive,
  PICKUP_RESUMES_LABEL,
} from "@/lib/checkout";

/** "13 Jan": the bar's phone line drops the weekday to stay on one line. */
const PICKUP_DAY_MONTH = PICKUP_RESUMES_LABEL.split(" ").slice(1).join(" ");

/**
 * The holiday-break notice (31 Dec 12:00 – 13 Jan 23:59 MU), in one place so
 * every surface says the same thing: the bag, the top of checkout, the
 * confirmation page and /shipping. Look B, picked by Rahvi on 23 Dec: an
 * ivory card with two champagne date tiles.
 *
 * Postage is posted with pick-up on Wed 13 Jan (Rahvi, 31 Dec), so the two
 * share a tile and the notice assumes they share a date (checkout.ts). From
 * 1 to 12 Jan the card and the bar also carry the free-postage offer; it
 * starts 12 hours after the notice and ends a day before it, so it has its
 * own check (freePostageActive).
 *
 * Renders nothing outside the window. The clock comes only from useAdventNow:
 * its server snapshot is the render time, so hydration matches, and the
 * browser re-checks every 30 s, so a cached or long-open page switches on
 * time. Never read `new Date()` here.
 */
export function BreakNotice({
  initialNow,
  variant,
  className = "",
}: {
  initialNow: number;
  variant: "card" | "compact";
  className?: string;
}) {
  const now = useAdventNow(initialNow);
  if (!breakNoticeActive(now)) return null;

  if (variant === "compact") {
    return (
      <p
        className={`font-sans text-[11px] font-semibold leading-[1.45] text-champagne-bronze-deep ${className}`}
      >
        On a little break: pick-up &amp; postage from {PICKUP_RESUMES_LABEL},
        home delivery from {DELIVERY_RESUMES_LABEL}. Orders stay open.
      </p>
    );
  }

  return (
    <div
      role="status"
      className={`rounded-[14px] border border-champagne-200 bg-cream-50 px-4 pb-3.5 pt-4 ${className}`}
    >
      <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-champagne-bronze-deep">
        <span aria-hidden="true">✦ </span>Holiday break
        <span aria-hidden="true"> ✦</span>
      </p>
      <p className="mt-1.5 font-display text-[21px] font-semibold leading-tight text-ink">
        We&apos;re on a little{" "}
        <em className="text-champagne-bronze-deep">break</em>
      </p>
      <p className="mb-3 mt-1.5 font-sans text-[13px] leading-[1.5] text-ink-soft">
        Order now: we&apos;ll set your pieces aside and send them as soon as
        we&apos;re back.
      </p>
      <div
        aria-hidden="true"
        className="mb-3 h-px bg-gradient-to-r from-transparent via-champagne-gold to-transparent"
      />
      {freePostageActive(new Date(now)) && (
        <p className="mb-3 flex items-center gap-2 font-sans text-[13px] leading-[1.4] text-ink">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-[18px] w-[18px] shrink-0 fill-none stroke-coral-500"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
          </svg>
          <span>
            <strong className="font-semibold">Free postage</strong> on every
            order until{" "}
            <strong className="font-semibold">{FREE_POSTAGE_UNTIL_LABEL}</strong>
          </span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <DateTile label="Pick-up & postage" date={PICKUP_RESUMES_LABEL} />
        <DateTile label="Home delivery" date={DELIVERY_RESUMES_LABEL} />
      </div>
    </div>
  );
}

function DateTile({ label, date }: { label: string; date: string }) {
  return (
    <div className="rounded-[10px] border border-champagne-200 bg-champagne-50 px-3 py-2.5">
      <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
        {label}
      </p>
      <p className="mt-0.5 font-display text-[17px] font-semibold leading-tight text-ink">
        {date}
      </p>
    </div>
  );
}

function Sep({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`text-[#C9A869] ${className}`}>
      ✦
    </span>
  );
}

/**
 * The champagne top bar that replaces every other bar copy while the notice
 * runs. No clock of its own: PromoBar decides when it shows, and tells it
 * whether the free-postage offer is running (1 – 12 Jan), which then leads.
 * 30 px tall like the coral bar (5 px padding, an 18 px line, 1 px gold
 * rules), so the swap at 12:00 doesn't move the page; one line on phones,
 * where it truncates.
 */
export function BreakBar({ freePostage }: { freePostage: boolean }) {
  return (
    <div className="flex items-center justify-center gap-2.5 overflow-hidden whitespace-nowrap border-y border-champagne-gold bg-champagne-50 px-4 py-[5px] text-center font-sans text-[12px] leading-[18px] text-ink md:px-6">
      <em className="shrink-0 font-display text-[14px] italic leading-[18px] text-champagne-bronze-deep">
        On a little break
      </em>
      <Sep />
      {freePostage ? (
        <span className="min-w-0 truncate">
          Free postage until {FREE_POSTAGE_UNTIL_LABEL}
        </span>
      ) : (
        <span className="min-w-0 truncate md:hidden">
          Pick-up &amp; postage from {PICKUP_DAY_MONTH}
        </span>
      )}
      {freePostage && <Sep className="hidden md:inline" />}
      <span className="hidden md:inline">
        Pick-up &amp; postage from {PICKUP_RESUMES_LABEL}
      </span>
      <Sep className="hidden md:inline" />
      <span className="hidden md:inline">
        Home delivery from {DELIVERY_RESUMES_LABEL}
      </span>
      {!freePostage && (
        <>
          <Sep className="hidden md:inline" />
          <span className="hidden md:inline">Orders stay open</span>
        </>
      )}
    </div>
  );
}

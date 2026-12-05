"use client";

import type { ReactNode } from "react";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { BaubleDecor } from "@/components/home/FestiveHero";
import { SaleHeroCopy } from "@/components/sale/SaleHeroCopy";
import { todaysDoor } from "@/lib/advent";
import { heroLook } from "@/lib/festive-hero";
import { spotlightCopy } from "@/lib/sale-spotlight";

/**
 * The homepage hero frame. While a "mono" sale runs (sale-spotlight.ts) it is
 * white with the sale copy. Otherwise, inside the festive window
 * (festive-hero.ts, until 25 Dec) it is look B (champagne + baubles) with
 * `festiveCopyAdvent` while an advent door is open (1–24 Dec: its second
 * button jumps to the gift box below) and `festiveCopy` otherwise, and after
 * that the blush hero with `defaultCopy`. The section carries
 * `data-festive` so the server-rendered tiles restyle through CSS.
 * Decided with the same browser clock as the promo bar (useAdventNow), so a
 * cached page switches back by itself when the sale ends, and
 * ?advent_preview= previews it. The product tiles (children) are picked on
 * the server.
 */
export function HeroShell({
  initialNow,
  defaultCopy,
  festiveCopy,
  festiveCopyAdvent,
  children,
}: {
  initialNow: number;
  defaultCopy: ReactNode;
  /** Festive copy: plain, and with the "Unwrap today’s door" button (1–24 Dec). */
  festiveCopy: ReactNode;
  festiveCopyAdvent: ReactNode;
  children: ReactNode;
}) {
  const now = useAdventNow(initialNow);
  const spotlight = spotlightCopy(now);
  const look = heroLook(now, spotlight != null);
  const festive = look === "festive";

  return (
    <section
      data-festive={festive ? "" : undefined}
      className={`group/hero relative overflow-hidden ${
        spotlight
          ? "border-b border-ink/10 bg-white"
          : festive
            ? "bg-[radial-gradient(ellipse_at_72%_45%,#F3E6D3_0%,#FAF3EA_48%,#FFFCF8_100%)]"
            : "bg-gradient-to-br from-[#FCE9E4] via-[#F8D5CD] to-[#F8B0A0]"
      }`}
    >
      {festive && <BaubleDecor />}
      {look === "default" && (
        <>
          <div className="absolute -right-20 -top-20 h-[220px] w-[220px] rounded-full bg-white/45" aria-hidden />
          <div className="absolute -bottom-8 -left-8 h-[120px] w-[120px] rounded-full bg-coral-500/15" aria-hidden />
          <span
            className="absolute right-20 top-12 font-display text-[22px] text-coral-450"
            style={{ transform: "rotate(15deg)" }}
            aria-hidden
          >
            ✦
          </span>
        </>
      )}

      <div className="relative mx-auto grid max-w-[1200px] gap-10 px-6 py-12 md:grid-cols-[1fr_1.4fr] md:items-center md:px-10 md:py-16">
        {spotlight ? (
          <SaleHeroCopy copy={spotlight} />
        ) : festive ? (
          todaysDoor(now) != null ? festiveCopyAdvent : festiveCopy
        ) : (
          defaultCopy
        )}
        {children}
      </div>
    </section>
  );
}

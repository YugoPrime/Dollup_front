"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { festiveTabLabel, type LatestTabSpec } from "@/lib/home-sections";

export type LatestTab = { id: LatestTabSpec["id"]; label: string; viewAll: string; href: string; content: ReactNode };

/**
 * "The latest pieces" with category tabs (WAI-ARIA tabs: arrow keys wrap,
 * Home, End, roving tabIndex). The server sends every panel's content, but
 * only the first panel is drawn at load; the others are drawn the first time
 * their tab opens (instantly, no fetch). That keeps 24 hidden cards out of the
 * page's first load, so the first screen stays as fast as before. The festive
 * tab reads "New collection" once the festive window ends, on the browser clock.
 */
export function LatestTabs({ tabs, initialNow }: { tabs: LatestTab[]; initialNow: number }) {
  const now = useAdventNow(initialNow);
  const [active, setActive] = useState(0);
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(() => new Set(tabs.length ? [tabs[0].id] : []));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();
  if (!tabs.length) return null;
  const current = tabs[Math.min(active, tabs.length - 1)];
  const labelOf = (t: LatestTab) => (t.id === "festive" ? festiveTabLabel(now) : t.label);

  function select(i: number) {
    setActive(i);
    const id = tabs[i]?.id;
    if (id) setDrawn((s) => (s.has(id) ? s : new Set(s).add(id)));
  }

  function onKey(e: KeyboardEvent, i: number) {
    let next: number;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    select(next);
    refs.current[next]?.focus();
  }

  return (
    <section className="bg-white py-8 md:py-12" aria-labelledby={`${uid}-h`}>
      <div className="mx-auto max-w-[1280px] px-4 md:px-10">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="font-sans text-[11px] font-bold uppercase tracking-[0.2em] text-coral-500">Just landed</p>
            <h2 id={`${uid}-h`} className="mt-1.5 font-display text-[28px] leading-none tracking-tight text-ink md:text-[40px]">
              The latest <em className="text-coral-500">pieces</em>
            </h2>
          </div>
          <Link
            href={current.href}
            className="hidden min-h-11 items-center gap-1.5 font-sans text-[12px] font-bold uppercase tracking-[0.12em] text-ink underline decoration-coral-300 underline-offset-[6px] md:inline-flex"
          >
            {current.viewAll} <span aria-hidden>→</span>
          </Link>
        </div>
        <div
          role="tablist"
          aria-label="Latest pieces by category"
          className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:mt-6 md:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((t, i) => {
            const selected = current.id === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                role="tab"
                type="button"
                id={`${uid}-${t.id}`}
                aria-selected={selected}
                aria-controls={`${uid}-${t.id}-p`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(i)}
                onKeyDown={(e) => onKey(e, i)}
                className={`shrink-0 rounded-full border px-4 py-2 font-sans text-[12px] font-semibold tracking-[0.04em] transition-colors md:px-5 ${
                  selected ? "border-ink bg-ink text-white" : "border-blush-300 bg-white text-ink hover:border-ink"
                }`}
              >
                {labelOf(t)}
              </button>
            );
          })}
        </div>
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`${uid}-${t.id}-p`}
            aria-labelledby={`${uid}-${t.id}`}
            hidden={current.id !== t.id}
            className="mt-5 md:mt-7"
          >
            {drawn.has(t.id) ? t.content : null}
          </div>
        ))}
        <Link
          href={current.href}
          className="mt-5 flex min-h-12 w-full items-center justify-center rounded-full border border-ink font-sans text-[12px] font-bold uppercase tracking-[0.12em] text-ink md:hidden"
        >
          {current.viewAll}
        </Link>
      </div>
    </section>
  );
}

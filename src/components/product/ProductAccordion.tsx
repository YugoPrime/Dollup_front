"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { BREAK_ETA_LINE, breakNoticeActive } from "@/lib/checkout";

type Section = { key: string; title: string; body: React.ReactNode };

export function ProductAccordion({
  descriptionHtml,
  sizeChartHtml,
  preorderEtaCopy,
  freeShippingLabel,
  initialNow,
}: {
  descriptionHtml: string;
  sizeChartHtml: string | null;
  preorderEtaCopy: string;
  freeShippingLabel: string;
  /** Render time, for the holiday-break line (re-checked in the browser). */
  initialNow: number;
}) {
  // Product stories land here: no next-day promise while the shop is on its
  // holiday break (31 Dec 12:00 – 13 Jan).
  const now = useAdventNow(initialNow);
  const etaCopy = breakNoticeActive(now) ? BREAK_ETA_LINE : preorderEtaCopy;
  const sections: Section[] = [
    {
      key: "size",
      title: "Size Chart",
      body: sizeChartHtml ? (
        <div
          className="font-sans text-[14px] leading-[1.6] text-ink-soft [&_img]:mt-2 [&_img]:max-w-full [&_img]:rounded-lg [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-blush-300 [&_th]:bg-blush-100 [&_th]:p-2 [&_th]:text-left [&_td]:border [&_td]:border-blush-300 [&_td]:p-2 [&_p:empty]:hidden [&_br+br]:hidden"
          dangerouslySetInnerHTML={{ __html: sizeChartHtml }}
        />
      ) : (
        <p className="font-sans text-[14px] leading-[1.6] text-ink-soft">
          True to size. If you&apos;re between sizes, message us on Instagram and we&apos;ll guide you.
        </p>
      ),
    },
    {
      key: "desc",
      title: "Description",
      body: descriptionHtml ? (
        <div
          className="prose-sm font-sans text-[14px] leading-[1.6] text-ink-soft [&_p]:mb-2 [&_strong]:text-ink [&_p:empty]:hidden"
          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
        />
      ) : (
        <p className="font-sans text-[14px] leading-[1.6] text-ink-soft">No description yet.</p>
      ),
    },
    {
      key: "materials",
      title: "Materials & care",
      body: <p className="font-sans text-[14px] leading-[1.6] text-ink-soft">Hand wash cold. Lay flat to dry. Do not bleach.</p>,
    },
    {
      key: "shipping",
      title: "Shipping",
      body: (
        <div className="font-sans text-[14px] leading-[1.6] text-ink-soft">
          <p>
            <strong className="text-ink">{etaCopy}</strong>
          </p>
          <p className="mt-1.5">
            Free delivery on orders {freeShippingLabel}+. Payment on delivery
            (cash or Juice) for home delivery and pickup.
          </p>
        </div>
      ),
    },
  ];

  const [open, setOpen] = useState<string>("size");

  return (
    <div className="border-t border-blush-100">
      {sections.map((s) => {
        const isOpen = open === s.key;
        return (
          <div key={s.key} className="border-b border-blush-100">
            <button
              onClick={() => setOpen(isOpen ? "" : s.key)}
              aria-expanded={isOpen}
              className="flex min-h-12 w-full items-center justify-between py-4 font-sans text-[14px] font-bold uppercase tracking-[0.1em] text-ink"
            >
              <span>{s.title}</span>
              <Plus
                size={18}
                aria-hidden="true"
                className={`shrink-0 text-coral-500 transition-transform ${isOpen ? "rotate-45" : ""}`}
              />
            </button>
            {isOpen && <div className="pb-4">{s.body}</div>}
          </div>
        );
      })}
    </div>
  );
}

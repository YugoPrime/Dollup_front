"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { defaultShade, type SectionRow, type Shade, type TrioOffer, type TrioProduct } from "@/lib/babe-trio";
import { formatPrice } from "@/lib/format";
import { BabeTrioCard } from "./BabeTrioCard";

// With the trio card under them the rows are a little tighter, so list + card stay near the video's height.
const ROW = {
  roomy: {
    link: "grid-cols-[64px_1fr_auto] gap-3.5 py-3 md:grid-cols-[72px_1fr_auto] md:gap-4 md:py-[18px] lg:grid-cols-[96px_1fr_auto] lg:gap-6",
    ask: "text-[21px] md:text-[24px] lg:text-[30px]",
    title: "mt-1 text-[14px] lg:mt-1.5 lg:text-[15px]",
    price: "text-[14px] lg:text-[16px]",
  },
  tight: {
    link: "grid-cols-[60px_1fr_auto] gap-3.5 py-2.5 md:grid-cols-[68px_1fr_auto] md:gap-5 md:py-3",
    ask: "text-[21px] md:text-[26px]",
    title: "mt-1 text-[14px]",
    price: "text-[14px] md:text-[15px]",
  },
} as const;

function Row({ row, shade, tight }: { row: SectionRow; shade: Shade; tight: boolean }) {
  const { ask, product } = row;
  const c = tight ? ROW.tight : ROW.roomy;
  const img = product.photos[shade];
  return (
    <li className={`border-b border-champagne-200 ${tight ? "" : "last:border-b-0"}`}>
      <Link
        href={`/products/${product.handle}`}
        className={`group grid items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-700 ${c.link}`}
      >
        <span className="relative block aspect-square overflow-hidden rounded-[10px] bg-blush-100">
          {img && (
            <Image
              src={img}
              alt=""
              fill
              sizes="(max-width: 768px) 64px, 96px"
              className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              style={{ objectPosition: product.pos[shade] }}
            />
          )}
        </span>
        <span className="min-w-0">
          <span className={`block font-display leading-[1.1] text-ink transition-colors group-hover:text-coral-700 ${c.ask}`}>
            {ask}
          </span>{" "}
          <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 font-sans leading-[1.35] text-ink-muted ${c.title}`}>
            {product.title}
            {row.inTrio ? (
              <span className="rounded-full border border-champagne-gold px-2 py-px font-sans text-[10px] font-bold uppercase tracking-[0.12em] text-champagne-bronze-deep">
                In the trio
              </span>
            ) : null}
          </span>
        </span>{" "}
        <span className={`whitespace-nowrap font-sans font-bold text-ink ${c.price}`}>
          {formatPrice(product.price, "mur")} <span aria-hidden="true">›</span>
        </span>
      </Link>
    </li>
  );
}

/** The four questions, each opening its product, and under them the trio card. One shade for the photos of both. */
export function BabeEssentialsList({
  rows,
  offer,
  glue,
}: {
  rows: SectionRow[];
  offer: TrioOffer | null;
  glue: TrioProduct | null;
}) {
  const [shade, setShade] = useState<Shade>(() => (offer ? defaultShade(offer) : "Nude"));
  return (
    <div>
      <ul>
        {rows.map((row) => (
          <Row key={row.ask} row={row} shade={shade} tight={offer != null} />
        ))}
      </ul>
      {offer ? <BabeTrioCard offer={offer} glue={glue} shade={shade} onShade={setShade} /> : null}
    </div>
  );
}

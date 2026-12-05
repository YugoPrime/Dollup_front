import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { HttpTypes } from "@medusajs/types";
import { ProductCard } from "@/components/ProductCard";
import { AFTER_DARK_PATH } from "@/lib/after-dark";
import { doorShelfProducts } from "@/lib/home-data";
import { HOME_LIMITS, hasPhoto, withoutIds } from "@/lib/home-sections";
import { getLatestCollectionTag, listProducts, resolveCategoryIdsFor } from "@/lib/products";

type Product = HttpTypes.StoreProduct;

const WINE_BG =
  "bg-[radial-gradient(ellipse_at_50%_30%,color-mix(in_srgb,var(--color-champagne-gold)_20%,transparent),transparent_62%),linear-gradient(to_bottom,var(--color-wine-800),var(--color-wine-950))]";

function GoldRule({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative h-px w-[96px] bg-champagne-gold after:absolute after:left-1/2 after:top-[-3px] after:h-1.5 after:w-1.5 after:-translate-x-1/2 after:rotate-45 after:bg-champagne-gold after:content-[''] ${className}`}
    />
  );
}

/** The way into After Dark: words only (no toy photo), through the existing 18+ gate. */
function AfterDarkTile() {
  return (
    <Link
      href={AFTER_DARK_PATH}
      className={`group flex h-full min-h-[300px] flex-col items-center justify-center rounded-xl px-4 py-8 text-center ${WINE_BG}`}
    >
      <span className="font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-champagne-gold">After Dark · 18+</span>
      <GoldRule className="my-3" />
      <span className="font-display text-[24px] leading-[1.1] text-champagne-50 md:text-[28px]">
        Feeling <em className="italic text-champagne-gold-soft">bold?</em>
      </span>
      <span className="mt-2 max-w-[200px] font-sans text-[12px] leading-[1.5] text-champagne-200">Adult toys and games, for grown-ups only.</span>
      <span className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-champagne-100 px-5 font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-wine-900 transition group-hover:bg-champagne-50">
        View 18+ <ArrowRight aria-hidden className="size-3.5" />
      </span>
    </Link>
  );
}

/**
 * "New lingerie": the newest lingerie with a photo (After Dark pieces stay out:
 * listProducts' default scope), minus today's door row, then the 18+ tile as
 * the last tile. Computer: 4 lingerie + the tile. Phone: swipe row, 6 + the tile.
 */
export async function LingerieAfterDark({ shelfDay }: { shelfDay: number | null }) {
  const [ids, doorRow, latest] = await Promise.all([
    resolveCategoryIdsFor(["lingerie"]).catch(() => [] as string[]),
    shelfDay == null ? Promise.resolve([] as Product[]) : doorShelfProducts(shelfDay),
    getLatestCollectionTag().catch(() => null),
  ]);
  if (!ids.length) return null;
  const res = await listProducts({ category: ids, order: "-created_at", limit: 20 }).catch((err) => {
    console.error("LingerieAfterDark failed:", err);
    return { products: [] as Product[] };
  });
  const items = withoutIds(res.products, new Set(doorRow.map((p) => p.id)))
    .filter(hasPhoto)
    .slice(0, HOME_LIMITS.lingerie);
  if (!items.length) return null;
  const tag = latest?.value ?? null;

  return (
    <section aria-labelledby="lingerie-home-title" className="bg-white py-8 md:py-12">
      <div className="mx-auto max-w-[1280px] px-4 md:px-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 md:mb-6">
          <h2 id="lingerie-home-title" className="font-display text-[26px] leading-[1.05] tracking-tight text-ink md:text-[38px]">
            New <em className="text-[#946A3B]">lingerie</em>
          </h2>
          <Link
            href="/shop?category=lingerie&sort=new"
            className="inline-flex min-h-11 items-center gap-1.5 font-sans text-[12px] font-bold uppercase tracking-[0.12em] text-ink underline decoration-[#D4B47A] underline-offset-[6px]"
          >
            Shop all lingerie <span aria-hidden>→</span>
          </Link>
        </div>
        <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-5 md:gap-4 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
          {items.map((p, i) => (
            <div key={p.id} className={`w-[44%] shrink-0 snap-start md:w-auto ${i >= 4 ? "md:hidden" : ""}`}>
              <ProductCard product={p} latestCollectionTag={tag} imageSizes="(max-width: 768px) 44vw, 240px" />
            </div>
          ))}
          <div className="w-[44%] shrink-0 snap-start md:w-auto">
            <AfterDarkTile />
          </div>
        </div>
      </div>
    </section>
  );
}

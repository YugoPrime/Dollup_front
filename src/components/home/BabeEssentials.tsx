import Link from "next/link";
import Image from "next/image";
import type { HttpTypes } from "@medusajs/types";
import { essentialsRows } from "@/lib/essentials-video";
import { formatPrice, getDisplayPrice } from "@/lib/format";
import { EssentialsVideo } from "./EssentialsVideo";

type Product = HttpTypes.StoreProduct;

// Per-handle row photo, kept separate from product.thumbnail so the product
// page's gallery isn't bound to the shot that reads best this small.
const ROW_IMAGES: Record<string, string> = {
  is2382: "https://cdn.dollupboutique.com/homepage/babe-essentials/is2382.jpg",
};
// Which part of a tall photo the square shows, where the middle misses the product.
const ROW_IMAGE_POSITION: Record<string, string> = { is2500: "50% 72%", is2382: "50% 40%" };

function Row({ ask, product }: { ask: string; product: Product }) {
  const handle = product.handle ?? "";
  const img = ROW_IMAGES[handle] ?? product.thumbnail ?? product.images?.[0]?.url;
  const price = getDisplayPrice(product);
  return (
    <li className="border-b border-champagne-200 last:border-b-0">
      <Link
        href={`/products/${handle}`}
        className="group grid grid-cols-[64px_1fr_auto] items-center gap-3.5 rounded-lg py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-700 md:grid-cols-[72px_1fr_auto] md:gap-4 md:py-[18px] lg:grid-cols-[96px_1fr_auto] lg:gap-6"
      >
        <span className="relative block aspect-square overflow-hidden rounded-[10px] bg-blush-100">
          {img && (
            <Image
              src={img}
              alt=""
              fill
              sizes="(max-width: 768px) 64px, 96px"
              className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              style={{ objectPosition: ROW_IMAGE_POSITION[handle] ?? "50% 50%" }}
            />
          )}
        </span>
        <span className="min-w-0">
          <span className="block font-display text-[21px] leading-[1.1] text-ink transition-colors group-hover:text-coral-700 md:text-[24px] lg:text-[30px]">
            {ask}
          </span>{" "}
          <span className="mt-1 block font-sans text-[14px] leading-[1.35] text-ink-muted lg:mt-1.5 lg:text-[15px]">
            {product.title}
          </span>
        </span>{" "}
        <span className="whitespace-nowrap font-sans text-[14px] font-bold text-ink lg:text-[16px]">
          {formatPrice(price.amount, price.currency)} <span aria-hidden="true">›</span>
        </span>
      </Link>
    </li>
  );
}

export function BabeEssentials({ products }: { products: Product[] }) {
  const rows = essentialsRows(products);
  if (!rows.length) return null;

  return (
    <section className="bg-white py-10 md:py-14">
      <div className="mx-auto max-w-[1100px] px-4 md:px-10">
        <header className="mb-6 text-center">
          <p className="mb-2 font-sans text-[11px] font-bold uppercase tracking-[0.2em] text-coral-500">Wardrobe heroes</p>
          <h2 className="font-display text-[28px] leading-none text-ink md:text-[36px]">
            Babe <em className="not-italic text-coral-450" style={{ fontStyle: "italic" }}>essentials</em>
          </h2>
          <p className="mx-auto mt-2 max-w-[420px] font-sans text-[14px] leading-[1.5] text-ink-muted">
            The little extras that make every look hit harder.
          </p>
        </header>

        {/* The video asks four questions; the list repeats them, each opening its product. */}
        <div className="grid gap-1.5 md:grid-cols-[333px_1fr] md:items-center md:gap-8 lg:gap-14">
          <EssentialsVideo />
          <ul>
            {rows.map(({ ask, product }) => (
              <Row key={ask} ask={ask} product={product} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

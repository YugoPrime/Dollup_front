import type { HttpTypes } from "@medusajs/types";
import { sectionData } from "@/lib/babe-trio";
import { BabeEssentialsList } from "./BabeEssentialsList";
import { EssentialsVideo } from "./EssentialsVideo";

type Product = HttpTypes.StoreProduct;

/**
 * Homepage "Babe essentials": the video asks four questions, the list repeats them, each opening its product, and
 * the Babe Trio card under the list sells three of them for one price. Only a few fields of each product go to the
 * browser (sectionData).
 */
export function BabeEssentials({ products }: { products: Product[] }) {
  const { rows, offer, glue } = sectionData(products);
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

        <div className={`grid md:grid-cols-[333px_1fr] md:items-center md:gap-8 lg:gap-14 ${offer ? "gap-4" : "gap-1.5"}`}>
          <EssentialsVideo />
          <BabeEssentialsList rows={rows} offer={offer} glue={glue} />
        </div>
      </div>
    </section>
  );
}

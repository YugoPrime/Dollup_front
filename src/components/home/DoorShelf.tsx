import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { DoorShelfGuard } from "@/components/home/DoorShelfGuard";
import { doorOfDay } from "@/lib/advent";
import { doorShelfProducts } from "@/lib/home-data";
import { doorShelfCopy } from "@/lib/home-sections";
import { getLatestCollectionTag } from "@/lib/products";

/**
 * "Door N · today only": the pieces today's price door applies to, with the
 * door price already on each card (ProductCard). Perk doors (free postage,
 * free delivery, gift, double points, happy hour) get no row. The guard
 * hides it in the browser once the day has moved on.
 */
export async function DoorShelf({ day, initialNow }: { day: number | null; initialNow: number }) {
  if (day == null) return null;
  const [products, latest] = await Promise.all([
    doorShelfProducts(day),
    getLatestCollectionTag().catch(() => null),
  ]);
  if (!products.length) return null;
  const door = doorOfDay(day);
  const copy = doorShelfCopy(door);

  return (
    <DoorShelfGuard day={day} initialNow={initialNow}>
      <section className="bg-[#FBF5EF] py-7 md:py-11" aria-labelledby="door-shelf-title">
        <div className="mx-auto max-w-[1280px] px-4 md:px-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 md:mb-6">
            <div>
              <p className="flex items-center gap-2 font-sans text-[11px] font-bold uppercase tracking-[0.2em] text-[#946A3B]">
                <span aria-hidden>✦</span> {copy.eyebrow}
              </p>
              <h2 id="door-shelf-title" className="mt-2 font-display text-[26px] leading-[1.05] tracking-tight text-ink md:text-[38px]">
                {copy.lead}
                {copy.accent && (
                  <>
                    {" "}
                    <em className="text-[#946A3B]">{copy.accent}</em>
                  </>
                )}
              </h2>
              <p className="mt-2 max-w-[560px] font-sans text-[13px] leading-[1.5] text-ink-soft md:text-[14px]">
                {copy.detail}
                {copy.note && ` ${copy.note}`}
              </p>
            </div>
            <Link
              href={door.href}
              className="inline-flex min-h-11 items-center gap-1.5 font-sans text-[12px] font-bold uppercase tracking-[0.12em] text-ink underline decoration-[#D4B47A] underline-offset-[6px]"
            >
              {copy.cta} <span aria-hidden>→</span>
            </Link>
          </div>
          <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-5 md:gap-4 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
            {products.map((p, i) => (
              <div key={p.id} className={`w-[44%] shrink-0 snap-start md:w-auto ${i >= 5 ? "md:hidden" : ""}`}>
                <ProductCard product={p} latestCollectionTag={latest?.value ?? null} imageSizes="(max-width: 768px) 44vw, 240px" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </DoorShelfGuard>
  );
}

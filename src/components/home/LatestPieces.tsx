import type { HttpTypes } from "@medusajs/types";
import { ProductCard } from "@/components/ProductCard";
import { LatestTabs } from "@/components/home/LatestTabs";
import { doorShelfProducts, lingerieRowProducts } from "@/lib/home-data";
import { HOME_LIMITS, hasPhoto, latestTabSpecs, withoutIds, type LatestTabSpec } from "@/lib/home-sections";
import { listProducts, resolveCategoryIdsFor, type ListProductsArgs } from "@/lib/products";

type Product = HttpTypes.StoreProduct;

function ProductGrid({ products, latestTag }: { products: Product[]; latestTag: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
      {products.map((p, i) => (
        <div key={p.id} className={i >= 4 ? "hidden md:block" : ""}>
          <ProductCard product={p} latestCollectionTag={latestTag} imageSizes="(max-width: 768px) 46vw, 290px" />
        </div>
      ))}
    </div>
  );
}

/**
 * "The latest pieces": Festive (the latest collection tag, dresses first,
 * lingerie last), Dresses, Beachwear, All new; newest first, 8 per tab with a
 * photo, minus the pieces already in today's door row and the "New lingerie"
 * row below. Empty tabs are left out; no tab left → nothing.
 */
export async function LatestPieces({
  latest,
  shelfDay,
  initialNow,
}: {
  latest: { id: string; value: string } | null;
  shelfDay: number | null;
  initialNow: number;
}) {
  const specs = latestTabSpecs(latest);
  const [dresses, lingerie, beachwear, doorRow, lingerieRow] = await Promise.all([
    resolveCategoryIdsFor(["dresses"]).catch(() => []),
    resolveCategoryIdsFor(["lingerie"]).catch(() => []),
    resolveCategoryIdsFor(["beachwear"]).catch(() => []),
    shelfDay == null ? Promise.resolve([] as Product[]) : doorShelfProducts(shelfDay),
    lingerieRowProducts(shelfDay),
  ]);
  const shownElsewhere = new Set([...doorRow, ...lingerieRow].map((p) => p.id));
  const categoryIds = { dresses, beachwear };

  function argsFor(t: LatestTabSpec): ListProductsArgs | null {
    if (t.id === "festive") {
      return {
        tag: t.tagId,
        prioritizeCategory: dresses.length ? dresses : undefined,
        deprioritizeCategory: lingerie.length ? lingerie : undefined,
      };
    }
    if (t.categoryHandle) {
      const ids = categoryIds[t.categoryHandle];
      return ids.length ? { category: ids } : null;
    }
    return {};
  }

  const lists = await Promise.all(
    specs.map(async (t) => {
      const args = argsFor(t);
      if (!args) return [];
      // 40: room for 8 after up to 16 pieces shown elsewhere and photo-less ones (the catalog is filtered in memory).
      const res = await listProducts({ ...args, order: "-created_at", limit: 40 }).catch((err) => {
        console.error(`LatestPieces ${t.id} failed:`, err);
        return { products: [] as Product[] };
      });
      return withoutIds(res.products, shownElsewhere).filter(hasPhoto).slice(0, HOME_LIMITS.tab);
    }),
  );

  const latestTag = latest?.value ?? null;
  const tabs = specs
    .map((t, i) => ({ spec: t, products: lists[i] }))
    .filter(({ products }) => products.length > 0)
    .map(({ spec, products }) => ({
      id: spec.id,
      label: spec.label,
      viewAll: spec.viewAll,
      href: spec.href,
      content: <ProductGrid products={products} latestTag={latestTag} />,
    }));
  if (!tabs.length) return null;
  return <LatestTabs tabs={tabs} initialNow={initialNow} />;
}

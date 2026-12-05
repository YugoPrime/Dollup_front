import Link from "next/link";
import { isFestiveCollectionTag, shopTagHeading } from "@/lib/festive-hero";
import { adventNowMs } from "@/lib/advent";
import { permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import {
  listProducts,
  listCategories,
  getTagIdByValue,
  expandCategoryWithDescendants,
  getLatestCollectionTag,
  getShopFacets,
  getCategoryHandlesWithStock,
  getSearchExampleCode,
  parseSearchQuery,
} from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { ShopFilterSidebar } from "@/components/shop/ShopFilterSidebar";
import { ShopSortDropdown } from "@/components/shop/ShopSortDropdown";
import { ShopMobileClient } from "@/components/shop/ShopMobileClient";
import { ShopTips } from "@/components/shop/ShopTips";
import { OptimisticGrid, OptimisticCardSlot } from "@/components/shop/OptimisticGrid";
import { AFTER_DARK_CATEGORY_HANDLES } from "@/lib/products-order";
import { AFTER_DARK_PATH, afterDarkRedirect } from "@/lib/after-dark";

export const revalidate = 300;

type SearchParams = Promise<{
  category?: string;
  q?: string;
  sort?: string;
  size?: string;
  color?: string;
  tag?: string;
  page?: string;
  on_sale?: string;
  price_min?: string;
  price_max?: string;
}>;

const PER_PAGE = 24;
const SITE_URL = "https://dollupboutique.com";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const sp = await searchParams;
  if (afterDarkRedirect(sp.category, sp.q)) return {};
  const title = sp.q
    ? `Search results for ${sp.q}`
    : sp.category
      ? `${titleCase(sp.category)}`
      : sp.on_sale === "1"
        ? "Sale"
        : "Shop";
  const canonical = buildShopCanonical(sp);

  return {
    title,
    description: "Shop dresses, lingerie, beachwear and accessories at Doll Up Boutique Mauritius.",
    alternates: { canonical },
    openGraph: {
      title,
      description: "Shop dresses, lingerie, beachwear and accessories at Doll Up Boutique Mauritius.",
      url: canonical,
    },
  };
}

export default async function ShopPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const ad = afterDarkRedirect(sp.category, sp.q);
  if (ad) permanentRedirect(ad);
  const categoryHandle = sp.category ?? null;
  const q = sp.q ?? undefined;
  const tagValue = sp.tag ?? null;
  const sortKey = sp.sort ?? "new";
  const onSale = sp.on_sale === "1";
  // Multi-select: ?size=S,M and ?color=red,blue. Split here so the page,
  // facet builder, and listProducts all see a clean string[] (single values
  // still work as a one-item array).
  const sizeFilter = parseMultiParam(sp.size);
  const colorFilter = parseMultiParam(sp.color);
  // For `selectedColor` (ProductCard hint), only use a single color: when the
  // shopper has selected 2+ colors, no per-color hero override is meaningful.
  // A single color typed into the search ("white dress in S") acts the same
  // way, so every card leads with its white photo.
  const queryColors = q ? parseSearchQuery(q).colors : [];
  const singleSelectedColor =
    colorFilter && colorFilter.length === 1
      ? colorFilter[0]
      : !colorFilter && queryColors.length === 1
        ? queryColors[0]
        : null;
  const priceMin = sp.price_min ? Number(sp.price_min) : undefined;
  const priceMax = sp.price_max ? Number(sp.price_max) : undefined;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  const [allCategories, latestCollection, stockedHandlesSet, exampleCode] = await Promise.all([
    listCategories(),
    getLatestCollectionTag().catch(() => null),
    getCategoryHandlesWithStock().catch(() => new Set<string>()),
    getSearchExampleCode().catch(() => null),
  ]);
  // Serialize to array so it crosses the client boundary cleanly. Empty set ⇒
  // upstream Medusa hiccup; the components fall back to "show everything" when
  // they receive an empty list, so the sidebar/sheet never blank-out the tree.
  const stockedHandles = Array.from(stockedHandlesSet);
  const shopCategories = allCategories
    .filter((c) => !AFTER_DARK_CATEGORY_HANDLES.includes(c.handle ?? ""))
    .map((c) => ({
      id: c.id,
      name: c.name,
      handle: c.handle,
      parent_category_id: c.parent_category_id,
    }));
  const latestTag = latestCollection?.value ?? null;
  // Trim trailing slashes so /shop?category=beachwear/ still matches "beachwear".
  const normalizedHandle = categoryHandle?.replace(/\/+$/, "") ?? null;
  const matchedCategory = normalizedHandle
    ? allCategories.find((c) => c.handle === normalizedHandle)
    : null;
  const categoryFilter = matchedCategory
    ? expandCategoryWithDescendants(matchedCategory.id, allCategories)
    : undefined;

  const tagId = tagValue ? await getTagIdByValue(tagValue).catch(() => null) : null;

  // Unfiltered default grid: the newest import used to lead "All products",
  // which put the After Dark range above the dresses. Keep "newest" within
  // each group but list the After Dark categories after everything else.
  // Any explicit filter, search, sale view or sort turns this off.
  const isDefaultGrid =
    !matchedCategory && !q && !tagValue && !onSale && sortKey === "new";
  // Festive collection page (/shop?tag=<latest>, until 25 Dec, Rahvi 30 Nov):
  // dresses first, lingerie last, nothing hidden. Newest order only: a chosen
  // sort, a search or the sale view keeps its own order.
  const isFestiveGrid =
    !!tagValue &&
    !q &&
    !onSale &&
    sortKey === "new" &&
    isFestiveCollectionTag(tagValue, latestTag, adventNowMs());
  const categoryTree = (handle: string) =>
    allCategories
      .filter((c) => c.handle === handle)
      .flatMap((c) => expandCategoryWithDescendants(c.id, allCategories));
  const prioritizeCategory = isFestiveGrid ? categoryTree("dresses") : undefined;
  const deprioritizeCategory = isDefaultGrid
    ? allCategories
        .filter((c) => AFTER_DARK_CATEGORY_HANDLES.includes(c.handle ?? ""))
        .flatMap((c) => expandCategoryWithDescendants(c.id, allCategories))
    : isFestiveGrid
      ? categoryTree("lingerie")
      : undefined;

  // Sort: "price-asc"/"price-desc" go through a server-side re-sort because
  // Store API order on a computed field is unreliable. Other keys map to
  // standard Medusa order strings.
  let order: string | undefined;
  let sortPrice: "asc" | "desc" | undefined;
  if (sortKey === "price-asc") sortPrice = "asc";
  else if (sortKey === "price-desc") sortPrice = "desc";
  else if (sortKey === "new") order = "-created_at";
  // "popular" falls through to default ordering — no popularity metric yet.

  // Fetch facets in parallel with the product list so the sidebar always shows
  // sizes/colors/price-range that exist within the current category/tag scope.
  const [productsRes, facets] = await Promise.all([
    // Cumulative pages: ?page=3 renders products 1..72 so "Load more" keeps
    // everything above it in place (no scroll-position loss, back button
    // still works, canonical stays per page for SEO).
    listProducts({
      limit: PER_PAGE * page,
      offset: 0,
      deprioritizeCategory,
      prioritizeCategory,
      q,
      category: categoryFilter,
      tag: tagId ?? undefined,
      order,
      onSale,
      size: sizeFilter,
      color: colorFilter,
      priceMin,
      priceMax,
      sortPrice,
    }).catch((err) => {
      console.error("Shop load failed:", err);
      return { products: [] as Awaited<ReturnType<typeof listProducts>>["products"], count: 0, region: null };
    }),
    getShopFacets({
      q,
      category: categoryFilter,
      tag: tagId ?? undefined,
      onSale,
    }).catch(() => ({ sizes: [], colors: [], priceMin: 0, priceMax: 0 })),
  ]);
  // Text-only pointer: toys never show in search, so say how many matched.
  const adMatches = q
    ? (
        await listProducts({ q, afterDark: "only", limit: 1 }).catch(() => ({
          count: 0,
        }))
      ).count
    : 0;
  const adPointer =
    adMatches > 0 ? (
      <Link
        href={`${AFTER_DARK_PATH}?q=${encodeURIComponent(q ?? "")}`}
        className="mt-2 inline-flex font-sans text-[13px] font-medium text-wine-800 underline underline-offset-2"
      >
        {adMatches} {adMatches === 1 ? "match" : "matches"} in After Dark (18+) →
      </Link>
    ) : null;
  // listProducts owns preorder/unlisted/out-of-stock filtering before
  // pagination, so the count and grid stay aligned.
  const products = productsRes.products;
  const total = productsRes.count;

  const title = q
    ? `Search: ${q}`
    : onSale
      ? matchedCategory?.name
        ? `${matchedCategory.name} on sale`
        : "Sale"
      : matchedCategory?.name ?? (tagValue ? shopTagHeading(tagValue, latestTag, adventNowMs()) : "All products");

  // Cross-sell strip: when a customer is browsing Lingerie, surface a soft
  // "spice up your love life" link into the Intimates catalog. The handle
  // check is case-sensitive against Medusa's slug ("lingerie").
  const showIntimatesTeaser = matchedCategory?.handle === "lingerie";

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(shopBreadcrumbJsonLd()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            shopItemListJsonLd(products, 1, PER_PAGE, title),
          ),
        }}
      />
      {showIntimatesTeaser ? (
        <Link
          href={AFTER_DARK_PATH}
          className="group block border-b border-blush-100 bg-gradient-to-r from-coral-500 via-coral-700 to-ink px-4 py-3 text-white transition hover:from-ink hover:via-coral-700 hover:to-coral-500 md:px-8 md:py-4"
        >
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4">
            <div>
              <p className="font-sans text-[11px] font-bold uppercase tracking-[0.22em] text-white/80">
                Feeling bold?
              </p>
              <p className="mt-0.5 font-display text-[18px] leading-tight md:text-[22px]">
                Spice up your love life.{" "}
                <em
                  className="not-italic text-blush-100"
                  style={{ fontStyle: "italic" }}
                >
                  Explore After Dark
                </em>
              </p>
            </div>
            <ArrowRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1 md:h-6 md:w-6"
            />
          </div>
        </Link>
      ) : null}

      <div className="border-b border-blush-100 bg-white px-4 py-4 md:flex md:items-end md:justify-between md:px-8 md:py-6">
        <div>
          <p className="font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
            <Link href="/" className="hover:text-coral-500">Home</Link>
            <span className="mx-1.5 text-blush-400">/</span>
            <span>Shop</span>
          </p>
          <h1 className="mt-1 font-display text-[28px] capitalize leading-none text-ink md:text-[44px]">
            {title} <em className="not-italic text-coral-450" style={{ fontStyle: "italic" }}>collection</em>
          </h1>
          <p className="mt-1.5 font-sans text-[12px] text-ink-muted md:text-[13px]">{total} {total === 1 ? "style" : "styles"}</p>
          {/* With no results the pointer sits in EmptyState instead: one line only. */}
          {products.length > 0 ? adPointer : null}
        </div>
        <div className="mt-3 md:mt-0">
          <ShopSortDropdown />
        </div>
      </div>

      <ShopMobileClient
        categories={shopCategories}
        stockedHandles={stockedHandles}
        facets={facets}
      />

      {/* Help bubbles for a shopper's first visits: search a code, filter by size/colour. */}
      <ShopTips
        exampleCode={exampleCode}
        hasQuery={!!q}
        hasSizeOrColor={!!(sizeFilter?.length || colorFilter?.length)}
        hasProducts={products.length > 0}
      />

      <div className="mx-auto grid max-w-[1280px] gap-6 px-4 pb-[72px] pt-3 md:grid-cols-[260px_1fr] md:items-start md:px-8 md:pb-12 md:pt-6">
        <ShopFilterSidebar
          categories={shopCategories}
          stockedHandles={stockedHandles}
          facets={facets}
        />
        <div>
          {products.length === 0 ? (
            <EmptyState pointer={adPointer} />
          ) : (
            <>
              <OptimisticGrid>
                <div id="shop-grid" className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-3 xl:grid-cols-4">
                  {products.map((p, index) => (
                    <OptimisticCardSlot key={p.id} productId={p.id}>
                      <ProductCard
                        product={p}
                        latestCollectionTag={latestTag}
                        selectedColor={singleSelectedColor}
                        selectedSizes={sizeFilter ?? null}
                        imagePriority={index < 2}
                      />
                    </OptimisticCardSlot>
                  ))}
                </div>
              </OptimisticGrid>
              <LoadMore page={page} total={total} shown={products.length} sp={sp} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function parseMultiParam(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const out = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return out.length ? out : undefined;
}

function buildShopCanonical(sp: Awaited<SearchParams>) {
  // Canonical is self-referential for paginated views (page > 1) so deep
  // pages get indexed independently. We omit volatile filters (size, color,
  // price ranges) — those are facets, not distinct pages — but keep the
  // category, tag, sale, and search-query filters since each is its own
  // landing-page intent.
  const params = new URLSearchParams();
  if (sp.category) params.set("category", sp.category);
  if (sp.q) params.set("q", sp.q);
  if (sp.tag) params.set("tag", sp.tag);
  if (sp.on_sale) params.set("on_sale", sp.on_sale);
  const pageNum = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  if (pageNum > 1) params.set("page", String(pageNum));
  const query = params.toString();
  return query ? `/shop?${query}` : "/shop";
}

function titleCase(value: string) {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function shopItemListJsonLd(
  products: Awaited<ReturnType<typeof listProducts>>["products"],
  page: number,
  perPage: number,
  listName: string,
) {
  const startPosition = (page - 1) * perPage + 1;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${listName} · Doll Up Boutique`,
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({
      "@type": "ListItem",
      position: startPosition + i,
      url: `${SITE_URL}/products/${p.handle}`,
      name: p.title,
    })),
  };
}

function shopBreadcrumbJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: SITE_URL,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Shop",
        item: `${SITE_URL}/shop`,
      },
    ],
  };
}

function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function EmptyState({ pointer }: { pointer: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-10 py-20 text-center">
      <p className="mb-2 font-display text-lg text-ink">No products found</p>
      <p className="font-sans text-[14px] text-ink-muted">Try adjusting your filters or check back soon.</p>
      {pointer}
    </div>
  );
}

function LoadMore({
  page,
  total,
  shown,
  sp,
}: {
  page: number;
  total: number;
  shown: number;
  sp: Awaited<SearchParams>;
}) {
  const hasMore = shown < total;

  const nextHref = (() => {
    const params = new URLSearchParams();
    if (sp.category) params.set("category", sp.category);
    if (sp.q) params.set("q", sp.q);
    if (sp.sort) params.set("sort", sp.sort);
    if (sp.size) params.set("size", sp.size);
    if (sp.color) params.set("color", sp.color);
    if (sp.tag) params.set("tag", sp.tag);
    if (sp.on_sale) params.set("on_sale", sp.on_sale);
    if (sp.price_min) params.set("price_min", sp.price_min);
    if (sp.price_max) params.set("price_max", sp.price_max);
    params.set("page", String(page + 1));
    return `/shop?${params.toString()}`;
  })();

  return (
    <nav
      aria-label="More products"
      className="mt-10 flex flex-col items-center gap-4 pb-6"
    >
      <p className="font-sans text-[13px] text-ink-soft" aria-live="polite">
        Showing {shown} of {total} {total === 1 ? "style" : "styles"}
      </p>
      {hasMore ? (
        <Link
          href={nextHref}
          scroll={false}
          className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-coral-500 bg-white px-8 font-sans text-[13px] font-bold uppercase tracking-[0.12em] text-coral-500 transition-colors hover:bg-blush-100"
        >
          Load more
        </Link>
      ) : null}
    </nav>
  );
}

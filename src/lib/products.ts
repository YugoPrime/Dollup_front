import "server-only";
import { deprioritizeCategories, prioritizeCategories } from "./products-order";
import { canonicalColor, COLOR_CANONICAL } from "./color-buckets";
import { SALE_CAMPAIGN } from "./sale-campaign";
import {
  distinctTiers,
  orderSaleProducts,
  parseTierParam,
  productSalePercent,
  saleCategoryChips,
  type SaleCategoryChip,
} from "./sale-listing";
import { unstable_cache } from "next/cache";
import { listStoreProducts, sdk } from "./medusa";
import { getRegion } from "./region";
import {
  createSnapshotState,
  downloadAllPages,
  readFresh,
  readStaleWhileRefresh,
  refreshSnapshot,
  trimSnapshots,
  type SnapshotState,
} from "./catalog-snapshot";
import type { HttpTypes } from "@medusajs/types";
import {
  isMysteryBoxProduct,
  isSalePriced,
  type CanonicalSize,
  type MysteryBoxSlot,
} from "@/lib/mystery-box";
import { isUnlisted } from "@/lib/visibility";
import {
  extractSleevePhrases,
  haystackHasToken,
  normalizeSearchText,
  normalizeSearchToken,
} from "@/lib/search-text";
import { applyAfterDarkScope, isAfterDark, type AfterDarkScope } from "@/lib/after-dark";
import { pickExampleCode } from "@/lib/shop-tips";

export const SHOP_FACETS_CACHE_TAG = "shop-facets";
export const PRODUCTS_CACHE_TAG = "products";
export const PRODUCT_TAGS_CACHE_TAG = "product-tags";
export const PRODUCT_CATEGORIES_CACHE_TAG = "product-categories";

const PRODUCT_LIST_FIELDS =
  "id,title,discountable,handle,thumbnail,metadata,created_at,updated_at," +
  "variants.id,variants.title,variants.sku,variants.metadata,variants.manage_inventory,+variants.inventory_quantity," +
  "variants.calculated_price.calculated_amount,variants.calculated_price.original_amount,variants.calculated_price.currency_code," +
  "variants.options.value,variants.options.option.title," +
  "options.title,options.values.value,images.url,tags.id,tags.value," +
  "categories.id,categories.name,categories.handle,categories.parent_category_id,collection.id";

// Keep catalog pages small enough that cold-cache bursts don't make Medusa
// hydrate one huge product graph per request. The loop below still assembles a
// full snapshot for filtering/search.
const CATALOG_BATCH_SIZE = 100;
const CATALOG_MAX_BATCHES = 12;
const CATALOG_REVALIDATE_SECONDS = 300;
// The product-page copy starts its next download at 4 minutes, so with
// steady traffic it is replaced before it reaches 5 and pages never fall back.
const PRODUCT_COPY_REFRESH_AFTER_MS = 240_000;
// After a failed catalog download, background refreshes pause this long.
const CATALOG_RETRY_AFTER_MS = 30_000;
// A direct product lookup is reused for at most a minute, never longer.
const DIRECT_LOOKUP_MAX_AGE_MS = 60_000;
const DIRECT_LOOKUP_MAX_ENTRIES = 1_000;
// After an order: Medusa clears its own stock cache from a background event
// handler, so the copies are read a few seconds later; and in a burst of
// orders each copy downloads at most once a minute.
const ORDER_SETTLE_MS = 5_000;
const ORDER_REFRESH_MIN_GAP_MS = 60_000;

// In-memory copies of the catalog per region, shared by every request of the
// long-running `next start` process. Callers derive their result from them
// with cheap in-memory filtering.
//
//  - list (listing fields): listProducts, getShopFacets,
//    getCategoryHandlesWithStock and the home rails. Stale-while-revalidate:
//    requests always get it at once; one older than CATALOG_REVALIDATE_SECONDS
//    is refreshed in the background for the next request. Only the very first
//    request after a restart waits for the download.
//  - detail (product-page fields): getProductByHandle. Used only while at most
//    CATALOG_REVALIDATE_SECONDS old, refreshed from 4 minutes. Otherwise (cold
//    start, a quiet spell, a product published since) the product page asks
//    Medusa directly; those answers (`direct`) are reused for at most a minute.
//    Before this copy, every product page asked Medusa once a minute per
//    product (873 calls an hour, measured 2026-12-20).
//
// An order refreshes both (refreshCatalogCopies, called by
// /api/catalog-refresh). Downloads go one batch at a time (downloadAllPages).
//
// Pinned on globalThis because Next can bundle this module into more than one
// server chunk (page vs route handler); plain module state would then be a
// separate copy per chunk, and an order refresh made by the route handler
// would not reach the pages.
type CatalogCopies = {
  list: SnapshotState<HttpTypes.StoreProduct[]>;
  detail: SnapshotState<Map<string, HttpTypes.StoreProduct>>;
  direct: SnapshotState<HttpTypes.StoreProduct | null>;
};
const catalogCopies: CatalogCopies = ((
  globalThis as { __dubCatalogCopies?: CatalogCopies }
).__dubCatalogCopies ??= {
  list: createSnapshotState(),
  detail: createSnapshotState(),
  direct: createSnapshotState(),
});
const catalogCopyReadOptions = {
  maxAgeMs: CATALOG_REVALIDATE_SECONDS * 1000,
  retryAfterMs: CATALOG_RETRY_AFTER_MS,
};

async function fetchAllStoreProducts(
  regionId: string,
): Promise<HttpTypes.StoreProduct[]> {
  return readStaleWhileRefresh(
    catalogCopies.list,
    regionId,
    () => downloadCatalogCopy(regionId, PRODUCT_LIST_FIELDS, "list"),
    catalogCopyReadOptions,
  );
}

// The detail copy indexed by handle, or undefined when it is missing or more
// than CATALOG_REVALIDATE_SECONDS old. From 4 minutes on, the next copy
// downloads in the background.
function freshProductDetailCopy(
  regionId: string,
): Map<string, HttpTypes.StoreProduct> | undefined {
  return readFresh(
    catalogCopies.detail,
    regionId,
    () => downloadProductDetailCopy(regionId),
    { ...catalogCopyReadOptions, refreshAfterMs: PRODUCT_COPY_REFRESH_AFTER_MS },
  );
}

// Asks Medusa for one product, for what the detail copy can't answer. An
// answer is reused for at most DIRECT_LOOKUP_MAX_AGE_MS. When Medusa fails,
// the last answer or the old copy is shown instead of an error page.
async function lookupProductDirect(
  handle: string,
  regionId: string,
): Promise<HttpTypes.StoreProduct | null> {
  const key = `${regionId}|${handle}`;
  const known = catalogCopies.direct.snapshots.get(key);
  if (known && Date.now() - known.startedAt <= DIRECT_LOOKUP_MAX_AGE_MS) return known.value;
  try {
    const { value } = await refreshSnapshot(catalogCopies.direct, key, async () => {
      const { products } = await listStoreProducts({
        handle,
        region_id: regionId,
        fields: PRODUCT_DETAIL_FIELDS,
        limit: 1,
      });
      return products?.[0] ?? null;
    });
    return value;
  } catch (err) {
    const older = catalogCopies.detail.snapshots.get(regionId)?.value.get(handle) ?? known?.value;
    if (older !== undefined) return older;
    throw err;
  } finally {
    trimSnapshots(catalogCopies.direct, {
      maxEntries: DIRECT_LOOKUP_MAX_ENTRIES,
      maxAgeMs: DIRECT_LOOKUP_MAX_AGE_MS,
      now: Date.now(),
    });
  }
}

async function downloadProductDetailCopy(
  regionId: string,
): Promise<Map<string, HttpTypes.StoreProduct>> {
  const products = await downloadCatalogCopy(regionId, PRODUCT_DETAIL_FIELDS, "detail");
  const byHandle = new Map<string, HttpTypes.StoreProduct>();
  for (const product of products) {
    if (product.handle) byHandle.set(product.handle, product);
  }
  return byHandle;
}

async function downloadCatalogCopy(
  regionId: string,
  fields: string,
  label: string,
): Promise<HttpTypes.StoreProduct[]> {
  try {
    return await downloadAllPages(
      (offset, limit) => listStoreProducts({ region_id: regionId, fields, limit, offset }),
      { batchSize: CATALOG_BATCH_SIZE, maxBatches: CATALOG_MAX_BATCHES },
    );
  } catch (err) {
    console.warn(`[catalog] ${label} copy download failed: ${(err as Error).message}`);
    throw err;
  }
}

/**
 * Downloads both catalog copies again after an order placed at `since`, so the
 * piece it took shows as sold within seconds instead of within 5 minutes:
 * from downloads that start ORDER_SETTLE_MS after the order (a download
 * already running may predate it), the product-page copy first, then the
 * shop copy, each at most once a minute. Never throws; returns the copies
 * that failed, which keep their previous contents.
 */
export async function refreshCatalogCopies(since: number): Promise<{ failed: string[] }> {
  let regionId: string;
  try {
    regionId = (await getRegion()).id;
  } catch {
    return { failed: ["detail", "list"] };
  }
  const options = { notBefore: since + ORDER_SETTLE_MS, minGapMs: ORDER_REFRESH_MIN_GAP_MS };
  const failed: string[] = [];
  try {
    await refreshSnapshot(
      catalogCopies.detail,
      regionId,
      () => downloadProductDetailCopy(regionId),
      options,
    );
    // Direct answers may predate the order; the fresh copy answers instead.
    catalogCopies.direct.snapshots.clear();
  } catch {
    failed.push("detail");
  }
  try {
    await refreshSnapshot(
      catalogCopies.list,
      regionId,
      () => downloadCatalogCopy(regionId, PRODUCT_LIST_FIELDS, "list"),
      options,
    );
  } catch {
    failed.push("list");
  }
  return { failed };
}

function getProductCollectionId(p: HttpTypes.StoreProduct): string | null {
  const direct = (p as { collection_id?: string | null }).collection_id;
  if (typeof direct === "string" && direct) return direct;
  const nested = (p as { collection?: { id?: string | null } | null }).collection;
  return nested?.id ?? null;
}

function getProductCreatedAt(p: HttpTypes.StoreProduct): number {
  const raw = (p as { created_at?: string | null }).created_at;
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

// Medusa v2 strips any field not explicitly listed here — including base scalars
// like title/handle/thumbnail. Omitting them breaks PDP h1, og:title, canonical,
// JSON-LD, and the homepage Babe-essentials tiles (links resolve to /products/undefined).
const PRODUCT_DETAIL_FIELDS =
  "id,title,discountable,handle,thumbnail,description,subtitle,metadata,*variants,*variants.calculated_price,*variants.options,+variants.inventory_quantity,+variants.manage_inventory,*options,*options.values,*images,*tags,*collection,*categories";

export type ListProductsArgs = {
  limit?: number;
  offset?: number;
  q?: string;
  category?: string | string[];
  collection?: string;
  tag?: string;
  // Category ids whose products are moved to the END of the list (stable)
  // before pagination. Used by the unfiltered /shop grid for After Dark.
  deprioritizeCategory?: string | string[];
  // Category ids whose products are moved to the FRONT (stable), before the
  // deprioritize step. Used by the festive collection page (dresses first).
  prioritizeCategory?: string | string[];
  order?: string;
  onSale?: boolean;
  // Server-side facet filters (Medusa Store API has no native equivalents).
  // Accept a single value (back-compat) or an array for multi-select
  // (e.g. size=["S","M"] = size S OR size M). Within a facet = OR;
  // across facets (size AND color) = AND.
  size?: string | string[];
  color?: string | string[];
  priceMin?: number;
  priceMax?: number;
  // Sort price asc/desc client-side after fetch — Medusa Store API doesn't
  // sort by computed `calculated_price` reliably, so when this is set we
  // page through results and re-sort.
  sortPrice?: "asc" | "desc";
  // When true, do not strip `metadata.unlisted` products. Used by the
  // private-unlock catalog. Defaults to false.
  unlocked?: boolean;
  // After Dark (intimates + toys) scope. Default "exclude": every catalog list
  // hides them. Only the After Dark page and toy page pass "only" / "all".
  afterDark?: AfterDarkScope;
};

// Not wrapped in unstable_cache: the data cache keeps one entry per argument
// set, so /shop page 1 (limit 24) and page 2 (limit 48) aged separately. A page
// size nobody had opened since a new collection went live answered its first
// visit with the old catalog, and "Load more" swapped the whole grid for it.
// Every call now filters the shared in-memory snapshot (milliseconds), so all
// pages of a listing see the same catalog, as /sale already does.
export async function listProducts(args: ListProductsArgs = {}) {
  return listProductsUncached(normalizeListProductArgs(args));
}

async function listProductsUncached(args: ListProductsArgs = {}) {
  const region = await getRegion();
  // All listings — including `q` search — route through the wide-fetch path.
  // Medusa Store API's `q` is a single-substring ILIKE on title/handle/description,
  // so "red dress" finds nothing in a catalog whose titles are "White Dress" with
  // a red color variant, or "Cute Red Floral Dress" (word order). Tokenized search
  // runs in-memory across title + handle + category + tag + variant.option.value.
  return listWithFacetFilters(args, region);
}

// Multi-select args may arrive as a comma-string ("S,M"), an array, or a
// single value. Normalize to a sorted, deduped string[] so cache keys are
// stable regardless of how the caller passed the value. Returns undefined
// when the input is empty so an unset filter doesn't generate a distinct
// cache entry.
function normalizeMultiArg(
  v: string | string[] | undefined,
): string[] | undefined {
  if (v == null) return undefined;
  const raw = Array.isArray(v) ? v : String(v).split(",");
  const cleaned = raw
    .map((s) => s.trim())
    .filter(Boolean);
  if (!cleaned.length) return undefined;
  return [...new Set(cleaned)].sort();
}

// Build a canonical lookup Set from a multi-select arg (string | string[] | undefined).
// Returns undefined when the input is empty so callers can short-circuit the filter.
// `canon` reduces messy spellings ("burgandy"/"Burgundy") to a single bucket;
// values that don't canonicalize are kept as-is so unknown sizes still work.
function toTargetSet(
  v: string | string[] | undefined,
  canon: (raw: string) => string | null,
): Set<string> | null {
  const arr = normalizeMultiArg(v);
  if (!arr) return null;
  const out = new Set<string>();
  for (const s of arr) {
    const c = canon(s) ?? s;
    if (c) out.add(c);
  }
  return out.size ? out : null;
}

function normalizeListProductArgs(args: ListProductsArgs): ListProductsArgs {
  return {
    limit: args.limit,
    offset: args.offset,
    q: args.q,
    category: Array.isArray(args.category)
      ? [...args.category].sort()
      : args.category,
    collection: args.collection,
    tag: args.tag,
    deprioritizeCategory: Array.isArray(args.deprioritizeCategory)
      ? [...args.deprioritizeCategory].sort()
      : args.deprioritizeCategory,
    prioritizeCategory: Array.isArray(args.prioritizeCategory)
      ? [...args.prioritizeCategory].sort()
      : args.prioritizeCategory,
    order: args.order,
    onSale: args.onSale,
    size: normalizeMultiArg(args.size),
    color: normalizeMultiArg(args.color),
    priceMin: args.priceMin,
    priceMax: args.priceMax,
    sortPrice: args.sortPrice,
    unlocked: args.unlocked,
    afterDark: args.afterDark ?? "exclude",
  };
}

// Unified facet filter: Medusa Store API has no native filters for on-sale,
// option values (size/color), price range, or tokenized search across variant
// options. We read the shared catalog snapshot and apply every filter —
// category / tag / collection / order included — in memory. Cheap on a
// ~500-product catalog, and the snapshot is reused across listProducts,
// getShopFacets, and getCategoryHandlesWithStock so the page renders without
// re-fetching the catalog per concern.
//
// `q` is parsed locally rather than forwarded to Medusa: Store API's `q` is a
// single-substring ILIKE on title/handle/description, so multi-word queries
// like "red dress" return zero rows when titles are "White Dress" with a red
// color variant or "Cute Red Floral Dress" (word order mismatch). The
// tokenized matcher below covers all of those.
async function listWithFacetFilters(
  args: ListProductsArgs,
  region: Awaited<ReturnType<typeof getRegion>>,
) {
  const all = await fetchAllStoreProducts(region.id);

  // Exclude pre-order products from the in-stock storefront.
  // These are served at /preorder/* and must not appear in /shop or homepage listings.
  // NOTE: count may be slightly inaccurate for in-stock pagination on catalogs where
  // many products are flagged is_preorder, but this is acceptable for Phase 1 (small catalog).
  let filtered: HttpTypes.StoreProduct[] = all.filter(
    (p) =>
      (p.metadata as Record<string, unknown> | null | undefined)?.is_preorder !== true,
  );
  filtered = applyAfterDarkScope(filtered, args.afterDark ?? "exclude");

  if (args.category) {
    const ids = new Set(Array.isArray(args.category) ? args.category : [args.category]);
    filtered = filtered.filter((p) =>
      (p.categories ?? []).some((c) => ids.has(c.id)),
    );
  }
  if (args.collection) {
    filtered = filtered.filter((p) => getProductCollectionId(p) === args.collection);
  }
  if (args.tag) {
    filtered = filtered.filter((p) => (p.tags ?? []).some((t) => t.id === args.tag));
  }
  // Honour `-created_at` here (the only order key callers use). Skip when a
  // price re-sort will run later, since that overrides the order anyway.
  if (args.order === "-created_at" && !args.sortPrice) {
    filtered = [...filtered].sort(
      (a, b) => getProductCreatedAt(b) - getProductCreatedAt(a),
    );
  }

  // Smart query parse: pulls size keywords ("small", "S", "free size") out as
  // an exact size filter, drops noise words ("size", "color", "in", "with",
  // "and"), then text-matches the remainder against title, handle, category,
  // tag, variant title/sku, variant option values (canonicalized for color, so
  // "burgundy" matches the misspelled "Burgandy" variant), and the manual
  // `metadata.search_terms` enrichment field.
  if (args.q) {
    const parsed = parseSearchQuery(args.q);
    if (parsed.sizes.length > 0 || parsed.colors.length > 0 || parsed.textTokens.length > 0) {
      filtered = filtered.filter((p) => productMatchesParsedQuery(p, parsed));
    }
  }

  // Strip `metadata.unlisted=true` BEFORE pagination slicing so categories
  // with many hidden products still return a full per-page window of public
  // products. The private-unlock catalog passes `unlocked: true` to retain
  // them.
  if (!args.unlocked) {
    filtered = filtered.filter(
      (p) =>
        !isUnlisted(p as unknown as { metadata?: unknown }),
    );
  }

  // Hide products where every variant is out of stock. Keep the product if
  // at least one variant has inventory (size/color the shopper can still buy).
  filtered = filtered.filter((p) =>
    (p.variants ?? []).some((v) => isVariantInStock(v)),
  );

  if (args.onSale) {
    filtered = filtered.filter((p) =>
      (p.variants ?? []).some((v) => {
        if (!isVariantInStock(v)) return false;
        const cp = readCalculatedPrice(v);
        const c = cp?.calculated_amount;
        const o = cp?.original_amount;
        return typeof c === "number" && typeof o === "number" && c < o;
      }),
    );
  }

  const sizeTargets = toTargetSet(args.size, (v) => canonicalSize(v) ?? v);
  if (sizeTargets) {
    filtered = filtered.filter((p) =>
      (p.variants ?? []).some((v) =>
        isVariantInStock(v) &&
        (v.options ?? []).some(
          (o) =>
            isSizeOption(o) &&
            sizeTargets.has(canonicalSize(o.value ?? "") ?? ""),
        ),
      ),
    );
  }

  const colorTargets = toTargetSet(args.color, (v) => canonicalColor(v));
  if (colorTargets) {
    filtered = filtered.filter((p) =>
      (p.variants ?? []).some((v) =>
        isVariantInStock(v) &&
        (v.options ?? []).some(
          (o) =>
            isColorOption(o) &&
            colorTargets.has(canonicalColor(o.value ?? "") ?? ""),
        ),
      ),
    );
  }

  if (args.priceMin != null || args.priceMax != null) {
    const lo = args.priceMin ?? -Infinity;
    const hi = args.priceMax ?? Infinity;
    filtered = filtered.filter((p) => {
      const amounts = (p.variants ?? [])
        .filter((v) => isVariantInStock(v))
        .map((v) => readCalculatedPrice(v)?.calculated_amount)
        .filter((a): a is number => typeof a === "number");
      if (!amounts.length) return false;
      const min = Math.min(...amounts);
      return min >= lo && min <= hi;
    });
  }

  if (args.sortPrice) {
    const dir = args.sortPrice === "asc" ? 1 : -1;
    filtered = [...filtered].sort((a, b) => {
      const ap = lowestPrice(a) ?? (dir > 0 ? Infinity : -Infinity);
      const bp = lowestPrice(b) ?? (dir > 0 ? Infinity : -Infinity);
      return (ap - bp) * dir;
    });
  }

  if (args.prioritizeCategory) {
    filtered = prioritizeCategories(
      filtered,
      Array.isArray(args.prioritizeCategory)
        ? args.prioritizeCategory
        : [args.prioritizeCategory],
    );
  }

  if (args.deprioritizeCategory) {
    filtered = deprioritizeCategories(
      filtered,
      Array.isArray(args.deprioritizeCategory)
        ? args.deprioritizeCategory
        : [args.deprioritizeCategory],
    );
  }

  const limit = args.limit ?? 24;
  const offset = args.offset ?? 0;
  return {
    products: filtered.slice(offset, offset + limit),
    count: filtered.length,
    region,
  };
}

// --- helpers shared by listWithFacetFilters and getShopFacets ---

// Words that carry no search intent on their own — they're verbal glue around
// real attributes ("dress IN size small", "lingerie WITH lace"). Removed
// before matching so the user can type natural phrases.
const SEARCH_NOISE_WORDS = new Set([
  "size", "color", "colour",
  "in", "with", "and", "&",
  "the", "a", "an",
  "of", "for", "to",
]);

// Multi-word phrases (matched before tokenization) that resolve to a canonical
// size. Lets "free size" or "extra small" stay together instead of splitting
// into individual tokens that match nothing.
const SIZE_PHRASE_MAP: Array<[RegExp, string]> = [
  [/\bfree\s+size\b/, "Free Size"],
  [/\bone\s+size\b/, "Free Size"],
  [/\bextra\s+small\b/, "XS"],
  [/\bextra\s+large\b/, "XL"],
];

// Single tokens that resolve directly to a canonical size. "small" → S,
// "xxl" → 2XL, etc. Distinct from the general SIZE_ALIASES used by the
// facet filter because some short tokens like "s" are too noisy to treat
// as a size unless the user already typed an explicit shape hint — but the
// shop search is intent-led, so we lean inclusive here.
const SIZE_WORD_MAP: Record<string, string> = {
  small: "S", medium: "M", large: "L",
  xs: "XS", s: "S", m: "M", l: "L", xl: "XL",
  "2xl": "2XL", xxl: "2XL", "3xl": "3XL", xxxl: "3XL", "4xl": "4XL",
  freesize: "Free Size", "free-size": "Free Size",
  onesize: "Free Size", "one-size": "Free Size",
};

export type ParsedSearchQuery = {
  sizes: string[];
  /** Canonical color buckets ("white", "blue") pulled out of the query. */
  colors: string[];
  textTokens: string[];
};

// Multi-word color phrases ("light blue", "off white", "hot pink") are
// extracted before tokenization so they resolve to one canonical bucket
// instead of splitting into "light" + "blue".
// Lazy: COLOR_CANONICAL is declared further down the module.
let colorPhrasesCache: string[] | null = null;
function colorPhrases(): string[] {
  if (!colorPhrasesCache) {
    colorPhrasesCache = Object.keys(COLOR_CANONICAL)
      .filter((k) => k.includes(" "))
      .sort((a, b) => b.length - a.length);
  }
  return colorPhrasesCache;
}

export function parseSearchQuery(q: string): ParsedSearchQuery {
  // "long sleeve" / "short sleeve" stay one phrase so "long" is not read as
  // a dress length (see search-text.ts).
  const sleeves = extractSleevePhrases(q.toLowerCase());
  let normalized = sleeves.rest;
  const sizes: string[] = [];
  const colors: string[] = [];

  // Extract multi-word size phrases first so they don't break apart.
  for (const [pattern, code] of SIZE_PHRASE_MAP) {
    if (pattern.test(normalized)) {
      sizes.push(code);
      normalized = normalized.replace(pattern, " ");
    }
  }
  for (const phrase of colorPhrases()) {
    const pattern = new RegExp(`\\b${phrase.replace(/\s+/g, "\\s+")}\\b`);
    if (pattern.test(normalized)) {
      const canon = canonicalColor(phrase);
      if (canon) colors.push(canon);
      normalized = normalized.replace(pattern, " ");
    }
  }

  const rawTokens = normalized
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const textTokens: string[] = [...sleeves.phrases];
  for (const token of rawTokens) {
    if (SEARCH_NOISE_WORDS.has(token)) continue;
    const sizeCode = SIZE_WORD_MAP[token];
    if (sizeCode) {
      sizes.push(sizeCode);
      continue;
    }
    // "off" alone maps to cream via COLOR_CANONICAL — only treat it as a
    // color when it came through the phrase pass ("off white").
    const colorCode = token === "off" ? null : canonicalColor(token);
    if (colorCode) {
      colors.push(colorCode);
      continue;
    }
    const text = normalizeSearchToken(token);
    if (text) textTokens.push(text);
  }

  return {
    sizes: [...new Set(sizes)],
    colors: [...new Set(colors)],
    textTokens,
  };
}

export function productMatchesParsedQuery(
  p: HttpTypes.StoreProduct,
  parsedIn: ParsedSearchQuery,
): boolean {
  let parsed = parsedIn;
  // Size filter: every parsed size must exist among the product's *purchasable*
  // variant size options. Out-of-stock variants are skipped so "lingerie in XL"
  // never returns a product whose only XL is sold out — matching the behaviour
  // of the sidebar size filter in listWithFacetFilters.
  //
  // Color filter: "white dress in S" must find an in-stock variant that is
  // BOTH white AND S — not a white XL plus a black S. So sizes and colors are
  // checked per variant. Products with no color option at all fall back to
  // text-matching the color word (title / search_terms enrichment).
  if (parsed.sizes.length > 0 || parsed.colors.length > 0) {
    const colorSet = new Set(parsed.colors);
    const sizesSeen = new Set<string>();
    let colorMatched = parsed.colors.length === 0;
    // Decide from ALL variants (not just in-stock) whether this product has a
    // color option, so a sold-out white never sneaks back in via text match.
    const hasColorOption = (p.variants ?? []).some((v) =>
      (v.options ?? []).some((o) => isColorOption(o)),
    );
    for (const v of p.variants ?? []) {
      if (!isVariantInStock(v)) continue;
      let vSize: string | null = null;
      let vColor: string | null = null;
      for (const o of v.options ?? []) {
        if (isSizeOption(o)) vSize = canonicalSize(o.value ?? "");
        else if (isColorOption(o)) vColor = canonicalColor(o.value ?? "");
      }
      const colorOk = parsed.colors.length === 0 || (vColor != null && colorSet.has(vColor));
      if (!colorOk) continue;
      colorMatched = true;
      if (vSize) sizesSeen.add(vSize);
    }
    if (parsed.colors.length > 0 && !hasColorOption) {
      // No color option on this product — let the color word act as text.
      parsed = { ...parsed, textTokens: [...parsed.textTokens, ...parsed.colors] };
    } else {
      if (!colorMatched) return false;
      if (!parsed.sizes.every((s) => sizesSeen.has(s))) return false;
    }
  }

  if (parsed.textTokens.length === 0) return true;

  // Fields are normalized like query tokens (lowercase, hyphens as spaces).
  const haystack: string[] = [];
  if (p.title) haystack.push(normalizeSearchText(p.title));
  if (p.handle) haystack.push(normalizeSearchText(p.handle));
  for (const c of p.categories ?? []) {
    if (c.name) haystack.push(normalizeSearchText(c.name));
    if (c.handle) haystack.push(normalizeSearchText(c.handle));
  }
  for (const t of p.tags ?? []) {
    const v = (t as { value?: string | null }).value;
    if (v) haystack.push(normalizeSearchText(v));
  }
  for (const v of p.variants ?? []) {
    if (v.title) haystack.push(normalizeSearchText(v.title));
    if (v.sku) haystack.push(normalizeSearchText(v.sku));
    for (const o of v.options ?? []) {
      const val = (o as { value?: string | null }).value;
      if (!val) continue;
      const lc = val.toLowerCase();
      haystack.push(normalizeSearchText(val));
      // Push canonicalized color so "burgundy" matches a "Burgandy" variant
      // even though the raw spelling differs.
      if (isColorOption(o)) {
        const canon = canonicalColor(lc);
        if (canon) haystack.push(canon);
      }
    }
  }

  // Manual enrichment: products can opt-in extra search terms via
  // metadata.search_terms (string with commas/pipes, or string[]). Lets the
  // admin tag a "White Dress" with `metadata.search_terms = "white, satin"`
  // for products where neither title nor variants carry the color word.
  const meta = (p.metadata ?? {}) as { search_terms?: unknown };
  if (typeof meta.search_terms === "string" && meta.search_terms.trim()) {
    for (const term of meta.search_terms.split(/[,|]/)) {
      const t = normalizeSearchText(term);
      if (t) haystack.push(t);
    }
  } else if (Array.isArray(meta.search_terms)) {
    for (const term of meta.search_terms) {
      if (typeof term === "string") {
        const t = normalizeSearchText(term);
        if (t) haystack.push(t);
      }
    }
  }

  return parsed.textTokens.every((token) => haystackHasToken(haystack, token));
}

type PriceRecord = {
  calculated_amount?: number | null;
  original_amount?: number | null;
} | null;

function readCalculatedPrice(v: HttpTypes.StoreProductVariant): PriceRecord {
  return (v as { calculated_price?: PriceRecord }).calculated_price ?? null;
}

function lowestPrice(p: HttpTypes.StoreProduct): number | null {
  const amounts = (p.variants ?? [])
    .filter((v) => isVariantInStock(v))
    .map((v) => readCalculatedPrice(v)?.calculated_amount)
    .filter((a): a is number => typeof a === "number");
  return amounts.length ? Math.min(...amounts) : null;
}

function isSizeOption(o: { option?: { title?: string | null } | null; option_id?: string | null }): boolean {
  const title = o.option?.title ?? "";
  return title.toLowerCase() === "size";
}

function isColorOption(o: { option?: { title?: string | null } | null; option_id?: string | null }): boolean {
  const title = o.option?.title ?? "";
  return title.toLowerCase() === "color";
}

function isVariantInStock(v: HttpTypes.StoreProductVariant): boolean {
  if (!v.manage_inventory) return true;
  return (v.inventory_quantity ?? 0) > 0;
}

// Returns the facets (sizes, colors, price min/max) available within the
// user's current category / tag / on-sale scope so the sidebar can render
// only what's actually buyable. Same fetch pattern as listWithFacetFilters
// but doesn't apply the size/color/price filters — those are what we're
// deriving the facets for.
export type ShopFacets = {
  sizes: string[];
  colors: string[];
  priceMin: number;
  priceMax: number;
};

export async function getShopFacets(args: {
  q?: string;
  category?: string | string[];
  tag?: string;
  onSale?: boolean;
}): Promise<ShopFacets> {
  const cacheKey = JSON.stringify({
    q: args.q ?? "",
    category: Array.isArray(args.category)
      ? [...args.category].sort()
      : args.category ?? "",
    tag: args.tag ?? "",
    onSale: args.onSale ? 1 : 0,
  });
  return cachedShopFacets(cacheKey, args);
}

// Facets are derived from the product snapshot, so keep their TTL and tags
// aligned with product invalidation. Otherwise the sidebar can advertise
// stale sizes/colors/prices for up to a day after stock changes.
const cachedShopFacets = unstable_cache(
  (_key: string, args: {
    q?: string;
    category?: string | string[];
    tag?: string;
    onSale?: boolean;
  }) => computeShopFacets(args),
  ["shop-facets"],
  {
    tags: [SHOP_FACETS_CACHE_TAG, PRODUCTS_CACHE_TAG],
    revalidate: CATALOG_REVALIDATE_SECONDS,
  },
);

async function computeShopFacets(args: {
  q?: string;
  category?: string | string[];
  tag?: string;
  onSale?: boolean;
}): Promise<ShopFacets> {
  const region = await getRegion();
  // Reads the shared catalog snapshot; category/tag/q/onSale are applied in
  // memory so the sidebar facets match the grid the customer is actually
  // seeing.
  const all = await fetchAllStoreProducts(region.id);

  let scoped: HttpTypes.StoreProduct[] = all.filter((p) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>;
    return (
      meta.is_preorder !== true &&
      !isUnlisted(p as unknown as { metadata?: unknown }) &&
      !isAfterDark(p) &&
      (p.variants ?? []).some((v) => isVariantInStock(v))
    );
  });
  if (args.category) {
    const ids = new Set(Array.isArray(args.category) ? args.category : [args.category]);
    scoped = scoped.filter((p) =>
      (p.categories ?? []).some((c) => ids.has(c.id)),
    );
  }
  if (args.tag) {
    scoped = scoped.filter((p) => (p.tags ?? []).some((t) => t.id === args.tag));
  }
  if (args.q) {
    const parsed = parseSearchQuery(args.q);
    if (parsed.sizes.length > 0 || parsed.colors.length > 0 || parsed.textTokens.length > 0) {
      scoped = scoped.filter((p) => productMatchesParsedQuery(p, parsed));
    }
  }
  if (args.onSale) {
    scoped = scoped.filter((p) =>
      (p.variants ?? []).some((v) => {
        if (!isVariantInStock(v)) return false;
        const cp = readCalculatedPrice(v);
        const c = cp?.calculated_amount;
        const o = cp?.original_amount;
        return typeof c === "number" && typeof o === "number" && c < o;
      }),
    );
  }

  const sizes = new Set<string>();
  const colors = new Set<string>();
  let lo = Infinity;
  let hi = -Infinity;

  for (const p of scoped) {
    for (const v of p.variants ?? []) {
      if (!isVariantInStock(v)) continue;
      for (const o of v.options ?? []) {
        if (isSizeOption(o) && o.value) sizes.add(o.value);
        if (isColorOption(o) && o.value) {
          const canon = canonicalColor(o.value);
          if (canon) colors.add(canon);
        }
      }
      const amt = readCalculatedPrice(v)?.calculated_amount;
      if (typeof amt === "number") {
        if (amt < lo) lo = amt;
        if (amt > hi) hi = amt;
      }
    }
  }

  const sortedSizes = sortSizes([...sizes]);
  const sortedColors = [...colors].sort();
  return {
    sizes: sortedSizes,
    colors: sortedColors,
    priceMin: lo === Infinity ? 0 : Math.floor(lo),
    priceMax: hi === -Infinity ? 0 : Math.ceil(hi),
  };
}

// Compact per-product facet index for the client. Used by the optimistic
// filter on /shop — the browser fetches /shop/facets.json once, then can
// instantly tell which products would match a size/color/price/onSale
// selection without waiting for an RSC round-trip. Only canonical sizes
// (S/M/L/...) and canonical colors are emitted so the payload matches what
// the filter UI offers.
export type ProductFacetEntry = {
  id: string;
  sizes: string[];   // canonical (S, M, L, XL, 2XL, ...)
  colors: string[];  // canonical color bucket
  price: number;     // lowest in-stock variant price; 0 if none
  onSale: boolean;   // any in-stock variant with calculated < original
};

export type ProductFacetIndex = {
  // Map from product id → its facet entry. Stored as array on the wire so
  // JSON stays compact and ordering matches the grid.
  entries: ProductFacetEntry[];
  // Bookkeeping so the client can validate the snapshot hasn't gone stale
  // relative to what the SSR grid shipped.
  generatedAt: number;
};

export async function getProductFacetIndex(): Promise<ProductFacetIndex> {
  return cachedProductFacetIndex();
}

const cachedProductFacetIndex = unstable_cache(
  async (): Promise<ProductFacetIndex> => {
    const region = await getRegion();
    const all = await fetchAllStoreProducts(region.id);
    const entries: ProductFacetEntry[] = [];
    for (const p of all) {
      // Skip preorder + unlisted — they aren't on /shop.
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      if (meta.is_preorder === true) continue;
      if (isUnlisted(p as unknown as { metadata?: unknown })) continue;
      if (isAfterDark(p)) continue;
      const sizes = new Set<string>();
      const colors = new Set<string>();
      let lowest = Infinity;
      let onSale = false;
      for (const v of p.variants ?? []) {
        if (!isVariantInStock(v)) continue;
        for (const o of v.options ?? []) {
          if (isSizeOption(o)) {
            const c = canonicalSize(o.value ?? "");
            if (c) sizes.add(c);
          }
          if (isColorOption(o)) {
            const c = canonicalColor(o.value ?? "");
            if (c) colors.add(c);
          }
        }
        const cp = readCalculatedPrice(v);
        const amt = cp?.calculated_amount;
        if (typeof amt === "number") {
          if (amt < lowest) lowest = amt;
          const orig = cp?.original_amount;
          if (typeof orig === "number" && amt < orig) onSale = true;
        }
      }
      if (lowest === Infinity) continue; // entirely out of stock
      entries.push({
        id: p.id,
        sizes: [...sizes],
        colors: [...colors],
        price: Math.round(lowest),
        onSale,
      });
    }
    return { entries, generatedAt: Date.now() };
  },
  ["product-facet-index-v1"],
  { tags: [PRODUCTS_CACHE_TAG], revalidate: CATALOG_REVALIDATE_SECONDS },
);

// --- /sale campaign page ---

export type SaleListing = {
  products: HttpTypes.StoreProduct[];
  /** Products matching the applied tier + category, before the page slice. */
  count: number;
  /** Distinct % tiers on sale, deepest first. */
  tiers: number[];
  categories: SaleCategoryChip[];
  /** What was applied; unknown `?off=` / `?category=` values fall back to all. */
  tier: number | null;
  category: { handle: string; name: string } | null;
};

/**
 * Everything the /sale grid needs, derived in memory from the shared catalog
 * snapshot (no extra Medusa calls beyond the cached category list). The
 * products come through listWithFacetFilters({ onSale: true }), so /sale
 * hides exactly what /shop?on_sale=1 hides: pre-orders, unlisted and sold-out
 * products, and anything without a reduced in-stock variant. Ordered by
 * orderSaleProducts with the campaign's featured handles and category order,
 * then filtered, so a chip keeps the same order inside its subset.
 */
export async function listSaleProducts(args: {
  tier?: string;
  category?: string;
  /** Category handles offered as chips (the header menu's level). */
  chipHandles: string[];
  limit: number;
}): Promise<SaleListing> {
  const region = await getRegion();
  const [{ products: onSale }, categories] = await Promise.all([
    listWithFacetFilters({ onSale: true, limit: Number.MAX_SAFE_INTEGER }, region),
    listCategories().catch(() => []),
  ]);

  const percents = new Map<string, number>();
  for (const p of onSale) {
    const pct = productSalePercent(p);
    if (pct != null) percents.set(p.id, pct);
  }
  const tiers = distinctTiers(percents.values());
  const tier = parseTierParam(args.tier, tiers);

  // Same handle matching as /shop: trailing slashes trimmed, descendants
  // included (?category=beachwear covers bikini sets, one-pieces, ...).
  const handle = args.category?.replace(/\/+$/, "");
  const matched = handle ? categories.find((c) => c.handle === handle) : undefined;
  const categoryIds = matched
    ? new Set(expandCategoryWithDescendants(matched.id, categories))
    : null;

  const filtered = orderSaleProducts(onSale, percents, categories, SALE_CAMPAIGN).filter(
    (p) =>
      (tier == null || percents.get(p.id) === tier) &&
      (!categoryIds || (p.categories ?? []).some((c) => categoryIds.has(c.id))),
  );

  return {
    products: filtered.slice(0, args.limit),
    count: filtered.length,
    tiers,
    categories: saleCategoryChips(onSale, categories, args.chipHandles),
    tier,
    category: matched ? { handle: matched.handle, name: matched.name } : null,
  };
}


// Canonical size whitelist for the shop filter — bra cup sizes (A/B/C/D),
// shoe sizes (37/38/...), and other one-off variant sizes are intentionally
// excluded so the filter stays clean and predictable.
const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "Free Size"];
const SIZE_ALIASES: Record<string, string> = {
  xs: "XS", s: "S", m: "M", l: "L", xl: "XL",
  "2xl": "2XL", xxl: "2XL", "3xl": "3XL", xxxl: "3XL", "4xl": "4XL",
  "free size": "Free Size", freesize: "Free Size", "free-size": "Free Size",
  "one size": "Free Size",
};
function canonicalSize(raw: string): string | null {
  const key = raw.trim().toLowerCase();
  return SIZE_ALIASES[key] ?? null;
}
function sortSizes(arr: string[]): string[] {
  // Only keep canonical sizes, dedupe, sort by SIZE_ORDER.
  const canonical = new Set<string>();
  for (const s of arr) {
    const c = canonicalSize(s);
    if (c) canonical.add(c);
  }
  return [...canonical].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));
}

// Returns the category id plus the ids of all its descendants. Used so that
// /shop?category=beachwear (a parent bucket with no direct products) still
// surfaces items from one-pieces, bikini-sets, cover-ups, etc.
export function expandCategoryWithDescendants(
  rootId: string,
  all: { id: string; parent_category_id: string | null }[],
): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const c of all) {
    const p = c.parent_category_id;
    if (!p) continue;
    const arr = childrenByParent.get(p) ?? [];
    arr.push(c.id);
    childrenByParent.set(p, arr);
  }
  const ids = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const child of childrenByParent.get(cur) ?? []) {
      if (!ids.has(child)) {
        ids.add(child);
        stack.push(child);
      }
    }
  }
  return [...ids];
}

// The product from the detail copy, or else straight from Medusa (see
// lookupProductDirect). No unstable_cache here: it hands back an entry of any
// age, and these lookups are now too rare to keep their entries fresh.
export async function getProductByHandle(handle: string) {
  const region = await getRegion();
  const product =
    freshProductDetailCopy(region.id)?.get(handle) ??
    (await lookupProductDirect(handle, region.id));
  // Every request gets its own object, as the data cache gave before: these
  // objects are shared by all requests and must never be changed by one.
  return { product: product ? structuredClone(product) : null, region };
}

const cachedCategories = unstable_cache(
  async () => {
    const { product_categories } = await sdk.store.category.list({
      fields: "id,name,handle,parent_category_id",
      limit: 100,
    });
    return product_categories ?? [];
  },
  ["product-categories-v1"],
  { tags: [PRODUCT_CATEGORIES_CACHE_TAG], revalidate: 600 },
);

export async function listCategories() {
  return cachedCategories();
}

// Returns the set of category handles that contain at least one publicly-listed,
// in-stock product. Ancestor handles are included too: if "dresses" has stock,
// "clothing" and "women" come along so the parent stays visible in nav/sidebar.
// Used to hide empty categories from the header menu and shop filter sidebar.
export async function getCategoryHandlesWithStock(): Promise<Set<string>> {
  return new Set(await cachedCategoryHandlesWithStock());
}

const cachedCategoryHandlesWithStock = unstable_cache(
  async (): Promise<string[]> => {
    const region = await getRegion();
    // Reads the shared catalog snapshot — the per-caller wide fetch this used
    // to do is now consolidated into fetchAllStoreProducts.
    const all = await fetchAllStoreProducts(region.id);

    const categories = await cachedCategories();
    const parentById = new Map<string, string | null>();
    const handleById = new Map<string, string>();
    const idByHandle = new Map<string, string>();
    for (const c of categories) {
      parentById.set(c.id, c.parent_category_id);
      handleById.set(c.id, c.handle);
      idByHandle.set(c.handle, c.id);
    }

    const stocked = new Set<string>();
    const markWithAncestors = (handle: string) => {
      if (stocked.has(handle)) return;
      stocked.add(handle);
      const id = idByHandle.get(handle);
      if (!id) return;
      let parentId = parentById.get(id) ?? null;
      while (parentId) {
        const parentHandle = handleById.get(parentId);
        if (!parentHandle || stocked.has(parentHandle)) break;
        stocked.add(parentHandle);
        parentId = parentById.get(parentId) ?? null;
      }
    };

    for (const p of all) {
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      if (meta.is_preorder === true) continue;
      if (isUnlisted(p as unknown as { metadata?: unknown })) continue;
      if (isAfterDark(p)) continue;
      const hasStock = (p.variants ?? []).some((v) => isVariantInStock(v));
      if (!hasStock) continue;
      for (const c of p.categories ?? []) {
        if (c?.handle) markWithAncestors(c.handle);
      }
    }
    return [...stocked];
  },
  ["category-handles-with-stock-v2"],
  // 5 min — stock barely moves faster than that and the cache auto-busts on
  // `revalidateTag(PRODUCTS_CACHE_TAG)` whenever a product mutates.
  { tags: [PRODUCTS_CACHE_TAG], revalidate: 300 },
);

// The example code in the header search box and the /shop tip: the newest
// in-stock piece with a code handle ("is2573" → "IS2573"), so the example
// always opens a real product. The old fixed "IS2123" had been removed.
export async function getSearchExampleCode(): Promise<string | null> {
  return cachedSearchExampleCode();
}

const cachedSearchExampleCode = unstable_cache(
  async (): Promise<string | null> => {
    const { products } = await listProducts({ limit: 24, order: "-created_at" });
    return pickExampleCode(products.map((p) => p.handle));
  },
  ["search-example-code-v1"],
  { tags: [PRODUCTS_CACHE_TAG], revalidate: 300 },
);

export async function listCollections() {
  const { collections } = await sdk.store.collection.list({
    fields: "id,title,handle",
    limit: 100,
  });
  return collections ?? [];
}

type ProductTag = { id: string; value: string };

const cachedProductTags = unstable_cache(
  async (): Promise<ProductTag[]> => {
    const res = await sdk.client.fetch<{
      product_tags: ProductTag[];
    }>("/store/product-tags", {
      method: "GET",
      query: { fields: "id,value", limit: 200 },
    });
    return res.product_tags ?? [];
  },
  ["product-tags-v1"],
  { tags: [PRODUCT_TAGS_CACHE_TAG], revalidate: 300 },
);

function listProductTags(): Promise<ProductTag[]> {
  return cachedProductTags();
}

/**
 * Resolves a product-tag value (e.g. "winter") to its Medusa tag id, used by
 * shop filtering. Returns null if no tag matches.
 */
export async function getTagIdByValue(value: string): Promise<string | null> {
  const target = value.trim().toLowerCase();
  if (!target) return null;
  for (const t of await listProductTags()) {
    if ((t.value ?? "").toLowerCase() === target) return t.id;
  }
  return null;
}

// Returns the product-tag id for the highest-numbered `collectionN` tag —
// used to surface the latest drop on the home page. Each new collection import
// (e.g. collection29) automatically becomes the new "latest" with no code change.
// The SDK doesn't expose store.productTag.list yet, so we hit the endpoint directly.
export async function getLatestCollectionTagId(): Promise<string | null> {
  const tag = await getLatestCollectionTag();
  return tag?.id ?? null;
}

export async function getLatestCollectionTag(): Promise<{ id: string; value: string } | null> {
  let best: { id: string; value: string; n: number } | null = null;
  for (const t of await listProductTags()) {
    const m = /^collection(\d+)$/i.exec(t.value);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (!best || n > best.n) best = { id: t.id, value: t.value, n };
  }
  return best ? { id: best.id, value: best.value } : null;
}

// Hero bento — surfaces the latest drop with category variety. We take the
// newest HERO_PER_CATEGORY_POOL items from each hero category (dresses, bikini /
// beachwear, lingerie), combine them, and shuffle-pick HERO_TILE_COUNT tiles so
// the mix re-rolls every 60s with the ISR cache. Ordering by created_at keeps it
// anchored to the most recent batch; intentionally NOT tag-gated (see
// getLatestCollectionTag — fresh imports often arrive untagged).
const HERO_TILE_COUNT = 5;
const HERO_PER_CATEGORY_POOL = 5;
const HERO_CATEGORY_HANDLES = ["dresses", "beachwear", "lingerie"] as const;
// Product handles kept out of the hero even when they're in the newest batch.
const HERO_EXCLUDED_HANDLES = new Set(["is2422"]);

async function resolveCategoryIds(handle: string): Promise<string[]> {
  const all = await listCategories();
  const root = all.find((c) => c.handle?.toLowerCase() === handle);
  if (!root) return [];
  return expandCategoryWithDescendants(root.id, all);
}

/** Ids of these category handles and all their descendants, no duplicates. Unknown handles add nothing. */
export async function resolveCategoryIdsFor(handles: readonly string[]): Promise<string[]> {
  const lists = await Promise.all(handles.map((h) => resolveCategoryIds(h.toLowerCase())));
  return [...new Set(lists.flat())];
}

function shuffleAndPick<T>(arr: readonly T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

/**
 * Returns products for the hero bento: the newest HERO_PER_CATEGORY_POOL items
 * from each hero category (dresses, bikini/beachwear, lingerie), combined and
 * shuffle-picked to HERO_TILE_COUNT so the hero features the latest drop with
 * category variety and re-rolls every 60s with the ISR cache.
 */
const cachedFeaturedProducts = unstable_cache(
  async () => listFeaturedUncached(),
  ["home-featured-products-v1"],
  {
    tags: [PRODUCTS_CACHE_TAG, PRODUCT_TAGS_CACHE_TAG, PRODUCT_CATEGORIES_CACHE_TAG],
    revalidate: 60,
  },
);

export async function listFeatured(): Promise<HttpTypes.StoreProduct[]> {
  return cachedFeaturedProducts();
}

async function listFeaturedUncached(): Promise<HttpTypes.StoreProduct[]> {
  const catIdsByHandle = await Promise.all(
    HERO_CATEGORY_HANDLES.map((h) =>
      resolveCategoryIds(h).catch(() => [] as string[]),
    ),
  );

  // Newest items per hero category, in parallel. Descendant categories are
  // folded in via resolveCategoryIds, so e.g. "lingerie" matches its children.
  const pools = await Promise.all(
    catIdsByHandle.map(async (catIds) => {
      if (catIds.length === 0) return [] as HttpTypes.StoreProduct[];
      try {
        const res = await listProducts({
          category: catIds,
          order: "-created_at",
          limit: HERO_PER_CATEGORY_POOL,
        });
        return res.products;
      } catch {
        return [] as HttpTypes.StoreProduct[];
      }
    }),
  );

  // Combine the per-category pools, dedupe, and drop thumbnail-less products
  // (a tile with no image renders blank), then shuffle-pick the hero tiles.
  const seen = new Set<string>();
  const pool: HttpTypes.StoreProduct[] = [];
  for (const products of pools) {
    for (const p of products) {
      if (seen.has(p.id)) continue;
      if (HERO_EXCLUDED_HANDLES.has(p.handle?.toLowerCase() ?? "")) continue;
      if (!(p.thumbnail ?? p.images?.[0]?.url)) continue;
      seen.add(p.id);
      pool.push(p);
    }
  }

  return shuffleAndPick(pool, HERO_TILE_COUNT);
}

// Festive hero (until 25 Dec, see festive-hero.ts): dresses lead. The newest
// HERO_DRESSES_POOL dresses (descendant categories included) with a photo,
// minus HERO_EXCLUDED_HANDLES, shuffle-picked to HERO_TILE_COUNT. The page
// falls back to listFeatured() when fewer than 3 come back (pickHeroTiles).
const HERO_DRESSES_POOL = 10;

const cachedHeroDresses = unstable_cache(
  async () => listHeroDressesUncached(),
  ["home-hero-dresses-v1"],
  {
    tags: [PRODUCTS_CACHE_TAG, PRODUCT_TAGS_CACHE_TAG, PRODUCT_CATEGORIES_CACHE_TAG],
    revalidate: 60,
  },
);

export async function listHeroDresses(): Promise<HttpTypes.StoreProduct[]> {
  return cachedHeroDresses();
}

async function listHeroDressesUncached(): Promise<HttpTypes.StoreProduct[]> {
  const catIds = await resolveCategoryIds("dresses").catch(() => [] as string[]);
  if (catIds.length === 0) return [];
  const res = await listProducts({
    category: catIds,
    order: "-created_at",
    limit: HERO_DRESSES_POOL,
  });
  const pool = res.products.filter(
    (p) =>
      !HERO_EXCLUDED_HANDLES.has(p.handle?.toLowerCase() ?? "") &&
      Boolean(p.thumbnail ?? p.images?.[0]?.url),
  );
  return shuffleAndPick(pool, HERO_TILE_COUNT);
}

// Babe Essentials products — hand-curated by handle. Order matters: index 0 is
// the big hero/portrait tile; the rest fill the small tiles + wide bottom.
// Edit this list to swap which products appear in the home page mosaic.
const ESSENTIALS_HANDLES = ["is2382", "is1362", "is1361", "is522"];

/**
 * Returns the curated "Babe essentials" products for the home page mosaic.
 * Looks them up by handle, preserving the order in ESSENTIALS_HANDLES.
 */
export async function listEssentials(): Promise<HttpTypes.StoreProduct[]> {
  const results = await Promise.all(
    ESSENTIALS_HANDLES.map((h) =>
      getProductByHandle(h)
        .then((r) => r.product)
        .catch(() => null),
    ),
  );
  return results.filter((p): p is HttpTypes.StoreProduct => p != null);
}

const MYSTERY_BOX_POOL_LIMIT = 200;

export async function listInStockProductsForSizes(
  sizes: CanonicalSize[],
  regionId: string,
): Promise<Partial<Record<CanonicalSize, MysteryBoxSlot[]>>> {
  const uniqueSizes = [...new Set(sizes)];
  const sizeSet = new Set<string>(uniqueSizes);
  const pools = Object.fromEntries(
    uniqueSizes.map((size) => [size, [] as MysteryBoxSlot[]]),
  ) as Partial<Record<CanonicalSize, MysteryBoxSlot[]>>;

  if (uniqueSizes.length === 0) return pools;

  const { products } = await listStoreProducts({
    region_id: regionId,
    limit: MYSTERY_BOX_POOL_LIMIT,
    fields:
      "id,title,handle,thumbnail,discountable,metadata," +
      "*categories,tags.value," +
      "variants.id,variants.sku,variants.title,+variants.inventory_quantity," +
      "+variants.manage_inventory,variants.metadata," +
      "variants.calculated_price.calculated_amount," +
      "variants.calculated_price.original_amount," +
      "variants.options.value",
  });

  for (const product of products) {
    // Never After Dark, Ali30 (collection30), unlisted or non-discountable.
    if (!isMysteryBoxProduct(product)) continue;

    for (const rawVariant of product.variants ?? []) {
      const variant = rawVariant as HttpTypes.StoreProductVariant & {
        inventory_quantity?: number | null;
      };

      if (variant.manage_inventory) {
        const qty = Number(variant.inventory_quantity ?? 0);
        if (!Number.isFinite(qty) || qty < 1) continue;
      }

      const size = (variant.options ?? [])
        .map((option) => canonicalSize(option.value ?? ""))
        .find(
          (value): value is CanonicalSize =>
            typeof value === "string" && sizeSet.has(value),
        );
      if (!size) continue;

      // A sale price would make the box worth less than its flat price.
      if (isSalePriced(variant.calculated_price)) continue;
      const price = Number(
        variant.calculated_price?.calculated_amount ?? 0,
      );
      if (!Number.isFinite(price) || price <= 0) continue;

      pools[size]?.push({
        productId: product.id,
        variantId: variant.id,
        sku: variant.sku ?? product.handle ?? product.id,
        title: product.title ?? "Untitled",
        size,
        thumbnail: pickVariantThumbnail(variant.metadata) ?? product.thumbnail ?? null,
        price_mur: Math.floor(price),
        available_quantity: variant.manage_inventory
          ? Math.max(0, Math.floor(Number(variant.inventory_quantity ?? 0)))
          : null,
      });
    }
  }

  return pools;
}

export async function listInStockProductsForSize(
  size: CanonicalSize,
  regionId: string,
): Promise<MysteryBoxSlot[]> {
  const pools = await listInStockProductsForSizes([size], regionId);
  return pools[size] ?? [];
}

// Variants are imported with `metadata.image_urls` (see
// inventory-audit/scripts/import-medusa.ts) — the first entry is the cover.
// Falling back to product.thumbnail makes every variant of IS1160 look like
// the white version, so prefer the variant image when present.
function pickVariantThumbnail(metadata: unknown): string | null {
  const urls = (metadata as { image_urls?: unknown } | null | undefined)
    ?.image_urls;
  if (!Array.isArray(urls)) return null;
  const first = urls.find(
    (u): u is string => typeof u === "string" && u.length > 0,
  );
  return first ?? null;
}

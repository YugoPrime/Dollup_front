import "server-only";
import { cache } from "react";
import type { HttpTypes } from "@medusajs/types";
import { doorOfDay } from "./advent";
import { HOME_LIMITS, doorShelfHandles, hasPhoto, pickShelfProducts, withoutIds } from "./home-sections";
import { listProducts, resolveCategoryIdsFor } from "./products";

/**
 * The pieces in today's door row (newest first, door exclusions and
 * photo-less pieces out). Empty on perk doors, for an unknown day, when no
 * category resolves, or on any error. Cached per request, so the sections
 * below the row reuse the same list to leave its pieces out.
 */
export const doorShelfProducts = cache(async (day: number): Promise<HttpTypes.StoreProduct[]> => {
  try {
    const door = doorOfDay(day);
    const handles = doorShelfHandles(door);
    if (!handles) return [];
    const ids = await resolveCategoryIdsFor(handles);
    if (!ids.length) return [];
    const res = await listProducts({ category: ids, order: "-created_at", limit: 24 });
    return pickShelfProducts(res.products, door);
  } catch (err) {
    console.error("doorShelfProducts failed:", err);
    return [];
  }
});

/**
 * The pieces in the "New lingerie" row: the newest lingerie with a photo,
 * minus today's door row. Cached per request, so the tabs above the row can
 * leave the same pieces out. Empty when lingerie does not resolve or on error.
 */
export const lingerieRowProducts = cache(async (shelfDay: number | null): Promise<HttpTypes.StoreProduct[]> => {
  const [ids, doorRow] = await Promise.all([
    resolveCategoryIdsFor(["lingerie"]).catch(() => [] as string[]),
    shelfDay == null ? Promise.resolve([] as HttpTypes.StoreProduct[]) : doorShelfProducts(shelfDay),
  ]);
  if (!ids.length) return [];
  const res = await listProducts({ category: ids, order: "-created_at", limit: 20 }).catch((err) => {
    console.error("lingerieRowProducts failed:", err);
    return { products: [] as HttpTypes.StoreProduct[] };
  });
  return withoutIds(res.products, new Set(doorRow.map((p) => p.id)))
    .filter(hasPhoto)
    .slice(0, HOME_LIMITS.lingerie);
});

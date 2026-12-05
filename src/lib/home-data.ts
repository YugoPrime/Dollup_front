import "server-only";
import { cache } from "react";
import type { HttpTypes } from "@medusajs/types";
import { doorOfDay } from "./advent";
import { doorShelfHandles, pickShelfProducts } from "./home-sections";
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

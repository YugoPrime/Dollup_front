import "server-only";
import { cache } from "react";
import { sdk, DEFAULT_REGION } from "./medusa";
import type { HttpTypes } from "@medusajs/types";
import { createSnapshotState, readStaleWhileRefresh, type SnapshotState } from "./catalog-snapshot";

// The store's region, kept in process memory for an hour. It used to live in
// unstable_cache, but most callers run inside other unstable_cache functions
// (product lookups, facets, home rails), and Next skips the cache of an
// unstable_cache nested in another: that cost one Medusa region call per
// product lookup (~1,000 an hour, measured 2026-12-20).
const REGION_MAX_AGE_MS = 60 * 60 * 1000;
const REGION_RETRY_AFTER_MS = 30_000;

// On globalThis for the same reason as the catalog copies in products.ts:
// Next can bundle this module into more than one server chunk.
const regionCopy: SnapshotState<HttpTypes.StoreRegion> = ((
  globalThis as { __dubRegionCopy?: SnapshotState<HttpTypes.StoreRegion> }
).__dubRegionCopy ??= createSnapshotState());

async function loadRegion(): Promise<HttpTypes.StoreRegion> {
  const { regions } = await sdk.store.region.list();
  if (!regions?.length) throw new Error("No Medusa regions configured");

  const match = regions.find((r) =>
    r.countries?.some(
      (c) => c.iso_2?.toLowerCase() === DEFAULT_REGION.toLowerCase(),
    ),
  );
  return match ?? regions[0];
}

export const getRegion = cache(() =>
  readStaleWhileRefresh(regionCopy, DEFAULT_REGION, loadRegion, {
    maxAgeMs: REGION_MAX_AGE_MS,
    retryAfterMs: REGION_RETRY_AFTER_MS,
  }),
);

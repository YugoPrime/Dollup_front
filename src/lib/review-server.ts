import "server-only";

import { sdk } from "@/lib/medusa";
import type { PublicReviewRequest } from "@/lib/review-client";

/**
 * The review link's public data, or null for an unknown token. Never cached:
 * the status changes the moment she sends her review. Other failures (backend
 * down) throw, so the page shows the error screen rather than "expired".
 */
export async function getReviewRequest(token: string): Promise<PublicReviewRequest | null> {
  try {
    return await sdk.client.fetch<PublicReviewRequest>(`/store/reviews/${encodeURIComponent(token)}`, {
      method: "GET",
      cache: "no-store",
    });
  } catch (err) {
    if ((err as { status?: number } | null)?.status === 404) return null;
    throw err;
  }
}

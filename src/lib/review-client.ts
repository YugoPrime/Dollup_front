"use client";

// Browser calls for the /review/[token] page (store API, backend review
// module). Both POSTs need a signed-in customer: the session cookie rides
// along with clientSdk. The server-side GET lives in review-server.ts so the
// server SDK never lands in the browser bundle.

import { clientSdk } from "@/lib/cart-client";
import type { ReviewKind } from "@/lib/review-points";
import { blobToBase64 } from "@/lib/review-photo";

export type PublicItem =
  | { type: "product"; title: string; thumbnail: string | null; product_id: string; photo_allowed: boolean }
  | { type: "discreet" }
  | { type: "other" };

/** GET /store/reviews/:token */
export type PublicReviewRequest = {
  first_name: string | null;
  last_name: string | null;
  display_id: number;
  kind: ReviewKind;
  status: "open" | "used" | "expired";
  items: PublicItem[];
};

export type ReviewSubmitBody = {
  words: string | null;
  photos: { product_id: string; photo_key: string }[];
  consent_website: boolean;
  consent_stories: boolean;
};

/** POST /store/reviews/:token */
export type SubmitResult = {
  review_id: string;
  points_now: number;
  points_pending: number;
  balance: number;
  welcome_pending: boolean;
  welcome_bonus: number;
};

const path = (token: string) => `/store/reviews/${encodeURIComponent(token)}`;

/** Uploads one resized JPEG for a product of the order. Returns its photo_key. */
export async function uploadReviewPhoto(token: string, productId: string, jpeg: Blob): Promise<string> {
  const base64 = await blobToBase64(jpeg);
  const res = await clientSdk.client.fetch<{ photo_key: string }>(`${path(token)}/photo`, {
    method: "POST",
    body: { product_id: productId, content_type: "image/jpeg", base64 },
  });
  return res.photo_key;
}

export async function submitReview(token: string, body: ReviewSubmitBody): Promise<SubmitResult> {
  return clientSdk.client.fetch<SubmitResult>(path(token), { method: "POST", body });
}

import { createHash, timingSafeEqual } from "node:crypto";

// POST /api/catalog-refresh is called by the Medusa backend after an order,
// with `Authorization: Bearer <STOREFRONT_REFRESH_SECRET>` (same value in both
// apps). Unset or shorter than 32 characters: the endpoint stays switched off.
const MIN_SECRET_LENGTH = 32;

export type RefreshAuth = "ok" | "denied" | "disabled";

export function checkRefreshAuth(
  authorization: string | null,
  secret: string | undefined,
): RefreshAuth {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return "disabled";
  const match = /^Bearer (.+)$/.exec(authorization ?? "");
  if (!match) return "denied";
  // Equal-length digests, so the comparison takes the same time whatever
  // the caller sent.
  const given = createHash("sha256").update(match[1]).digest();
  const expected = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, expected) ? "ok" : "denied";
}

// The request body is only used for the log line: `{ reason, order_id }`.
export function refreshReasonForLog(body: unknown): string {
  if (!body || typeof body !== "object") return "unknown";
  const { reason, order_id: orderId } = body as { reason?: unknown; order_id?: unknown };
  const clean = (v: unknown) =>
    typeof v === "string" ? v.replace(/[^\w.-]/g, "").slice(0, 64) : "";
  return [clean(reason), clean(orderId)].filter(Boolean).join(" ") || "unknown";
}

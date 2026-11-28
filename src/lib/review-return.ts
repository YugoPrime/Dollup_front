// Review links (/review/<token>) carry a token that opens a customer's first
// name and order number, so:
// - "Forgot password?" on the review page remembers the link for 2 hours, and
//   /reset-password sends her back to it after the reset (via /login).
// - Analytics must never see the token (withoutReviewToken, isReviewPath).
// Pure apart from the two localStorage wrappers at the bottom, which only
// touch `window` when called, so review-return.test.ts runs in plain Node.
import { safeRedirectPath } from "./safe-redirect"

export const REVIEW_RETURN_KEY = "dub_review_return"
export const REVIEW_RETURN_TTL_MS = 2 * 60 * 60 * 1000
const REVIEW_PREFIX = "/review/"

/** "/review/<token>" (a token is required; "/review" or "/reviews/x" are not). */
export function isReviewPath(pathname: string): boolean {
  return pathname.startsWith(REVIEW_PREFIX) && pathname.length > REVIEW_PREFIX.length
}

/** A same-site review path, or null for anything else. */
function cleanReviewPath(value: unknown): string | null {
  if (typeof value !== "string") return null
  const safe = safeRedirectPath(value, "")
  return safe && safe === value && isReviewPath(safe) ? safe : null
}

/** What to store for `path` at time `now`, or null when it isn't a review path. */
export function reviewReturnValue(path: string, now: number): string | null {
  const clean = cleanReviewPath(path)
  return clean ? JSON.stringify({ path: clean, at: now }) : null
}

/** The stored review path if it is valid and under 2 hours old, else null. */
export function readReviewReturn(raw: string | null, now: number): string | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as { path?: unknown; at?: unknown }
    const path = cleanReviewPath(v?.path)
    const at = typeof v?.at === "number" ? v.at : NaN
    // A small allowance for clock drift; anything stamped in the future beyond it is junk.
    if (!path || !Number.isFinite(at) || at > now + 60_000 || now - at > REVIEW_RETURN_TTL_MS) return null
    return path
  } catch {
    return null
  }
}

/** `url` with any review token removed: ".../review/<token>?x" -> ".../review". */
export function withoutReviewToken(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url)
    return isReviewPath(u.pathname) ? `${u.origin}/review` : url
  } catch {
    return undefined
  }
}

/** Browser only: remember this review link for the password-reset round trip. */
export function saveReviewReturn(path: string): void {
  const value = reviewReturnValue(path, Date.now())
  if (!value) return
  try {
    window.localStorage.setItem(REVIEW_RETURN_KEY, value)
  } catch {
    // Storage blocked: she lands on /account after the reset, as before.
  }
}

/** Browser only: the remembered review link (if still valid), cleared either way. */
export function takeReviewReturn(): string | null {
  try {
    const path = readReviewReturn(window.localStorage.getItem(REVIEW_RETURN_KEY), Date.now())
    window.localStorage.removeItem(REVIEW_RETURN_KEY)
    return path
  } catch {
    return null
  }
}

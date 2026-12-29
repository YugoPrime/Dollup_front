// Pages whose address IS the key: a review link opens a customer's name and
// order number, a gift voucher link shows a code worth money. Their address
// must never reach GA4, the Meta Pixel or the Meta CAPI. TagManager's inline
// script repeats this list (it runs before any module loads): change both.
export const PRIVATE_LINK_PREFIXES = ["/review/", "/gift-voucher/"] as const

/** "/review/<token>" or "/gift-voucher/<token>" (not "/gift-voucher" itself). */
export function isPrivateLinkPath(pathname: string): boolean {
  return PRIVATE_LINK_PREFIXES.some((p) => pathname.startsWith(p) && pathname.length > p.length)
}

/** `url` with any private token removed: ".../review/<token>?x" -> ".../review". */
export function withoutPrivateToken(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url)
    const prefix = PRIVATE_LINK_PREFIXES.find((p) => u.pathname.startsWith(p) && u.pathname.length > p.length)
    return prefix ? `${u.origin}${prefix.slice(0, -1)}` : url
  } catch {
    return undefined
  }
}

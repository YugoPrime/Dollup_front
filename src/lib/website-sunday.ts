// Website Sunday: 10% off website orders every Mauritius Sunday (spec
// docs/superpowers/specs/2026-12-14-website-sunday-design.md). The discount
// itself is a Medusa promotion kept on the next Sunday by a backend job; this
// file only decides what the site SAYS. Client-safe and pure, so the browser
// re-checks it on cached pages (useAdventNow), like advent.ts.
//
// Off switch: backend env WEBSITE_SUNDAY_FROM (stops the discount and the
// story) AND `from` here (stops the bar). Change both.
import { muDateParts } from "./checkout"
import type { BarCopy } from "./advent"

export const WEBSITE_SUNDAY = { from: "2026-12-20", percent: 10 } as const

const CODE = "WEBSITE-SUNDAY"
const TEST_PREFIX = "WEBSITE-SUNDAY-TEST"

export function isWebsiteSundayCode(code: string | null | undefined): boolean {
  if (!code) return false
  return code === CODE || code.startsWith(TEST_PREFIX)
}

const pad2 = (n: number) => String(n).padStart(2, "0")

/** True on a Mauritius Sunday on or after WEBSITE_SUNDAY.from. */
export function isWebsiteSunday(now: number): boolean {
  const { year, month, day, dow } = muDateParts(new Date(now))
  if (dow !== 0) return false
  const today = `${year}-${pad2(month + 1)}-${pad2(day)}`
  return today >= WEBSITE_SUNDAY.from
}

export function websiteSundayBarCopy(now: number): BarCopy | null {
  if (!isWebsiteSunday(now)) return null
  return {
    lead: `Website Sunday · ${WEBSITE_SUNDAY.percent}% off your order today →`,
    href: "/shop",
    // The trio's pieces are left out of the 10% (they already carry the trio price).
    tail: "Website orders only · toys and Babe Trio items not included",
  }
}

type Adj = { code?: string | null; amount?: number | null }
type CartLike = { items?: { adjustments?: Adj[] | null }[] | null } | null | undefined

/** What the Sunday 10% takes off this bag (item adjustments only). */
export function sundaySavings(cart: CartLike): number {
  return (cart?.items ?? []).reduce(
    (sum, item) =>
      sum +
      (item.adjustments ?? []).reduce(
        (s, a) => s + (isWebsiteSundayCode(a.code) ? Number(a.amount ?? 0) : 0),
        0,
      ),
    0,
  )
}

/**
 * Order money rows (success page), same contract as the backend's
 * src/lib/order-totals.ts: listed subtotal − discount + shipping = total.
 */
export function orderTotalsRows(
  items: { unit_price: number; quantity: number }[],
  shippingTotal: number,
  total: number,
): { subtotal: number; discount: number; shipping: number; total: number } {
  const subtotal = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0)
  const discount = Math.max(0, subtotal + shippingTotal - total)
  return { subtotal, discount, shipping: shippingTotal, total }
}

/**
 * The checkout summary's discount rows. `discountTotal` (Medusa
 * discount_total) holds every promotion, the Sunday 10% and the Babe Trio
 * included, plus the rewards redemption and shipping discounts; with a manual
 * code, the code's row is what is left after those. Items-side rows always
 * add up:
 *   sunday + trio + offers + promo + redeem = listedSubtotal − itemSubtotal
 */
export function checkoutDiscountRows(a: {
  listedSubtotal: number
  itemSubtotal: number
  discountTotal: number
  redeem: number
  shippingDiscount: number
  hasManualPromo: boolean
  sunday: number
  /** trioSavings(cart) from babe-trio.ts. */
  trio: number
}): { sunday: number; trio: number; offers: number; promo: number } {
  const promo = a.hasManualPromo
    ? Math.max(0, a.discountTotal - a.redeem - a.shippingDiscount - a.sunday - a.trio)
    : 0
  const itemsOff = Math.max(0, a.listedSubtotal - a.itemSubtotal - a.redeem)
  const sunday = Math.min(a.sunday, itemsOff)
  const trio = Math.min(a.trio, itemsOff - sunday)
  const offers = Math.max(0, itemsOff - promo - sunday - trio)
  return { sunday, trio, offers, promo }
}

// Website Sunday: clock + cart readers. Plain script: `npx tsx src/lib/website-sunday.test.ts`.
import {
  WEBSITE_SUNDAY,
  checkoutDiscountRows,
  isWebsiteSunday,
  isWebsiteSundayCode,
  orderTotalsRows,
  sundaySavings,
  websiteSundayBarCopy,
} from "./website-sunday"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}
const at = (iso: string) => Date.parse(iso)

check("config", WEBSITE_SUNDAY, { from: "2026-12-20", percent: 10 })

// Mauritius time (UTC+4)
check("Sun 20 Dec 00:00 MU", isWebsiteSunday(at("2026-12-20T00:00:00+04:00")), true)
check("Sat 19 Dec 23:59:59 MU", isWebsiteSunday(at("2026-12-19T23:59:59+04:00")), false)
check("Sun 13 Dec (before from)", isWebsiteSunday(at("2026-12-13T12:00:00+04:00")), false)
check("Sun 27 Dec 23:59:59 MU", isWebsiteSunday(at("2026-12-27T23:59:59+04:00")), true)
check("Mon 28 Dec 00:00 MU", isWebsiteSunday(at("2026-12-28T00:00:00+04:00")), false)
check("Sun 3 Jan 2027", isWebsiteSunday(at("2027-01-03T09:00:00+04:00")), true)

check("bar copy on a Sunday", websiteSundayBarCopy(at("2026-12-27T09:00:00+04:00")), {
  lead: "Website Sunday · 10% off your order today →",
  href: "/shop",
  tail: "Website orders only · toys and Babe Trio items not included",
})
check("no bar copy on a Monday", websiteSundayBarCopy(at("2026-12-28T09:00:00+04:00")), null)

check("codes", [isWebsiteSundayCode("WEBSITE-SUNDAY"), isWebsiteSundayCode("WEBSITE-SUNDAY-TEST-1"), isWebsiteSundayCode("ADVENT-06"), isWebsiteSundayCode(null)], [true, true, false, false])

const cart = {
  items: [
    { id: "l1", quantity: 1, adjustments: [{ code: "WEBSITE-SUNDAY", amount: 98 }, { code: "ADVENT-06", amount: 200 }] },
    { id: "l2", quantity: 1, adjustments: [{ code: "WEBSITE-SUNDAY", amount: 33 }, { code: null, amount: 50 }] },
    { id: "l3", quantity: 1, adjustments: null },
  ],
  shipping_methods: [{ adjustments: [{ code: "FREE", amount: 150 }] }],
}
check("sundaySavings: only Sunday item adjustments", sundaySavings(cart), 131)
check("sundaySavings: empty cart", sundaySavings(null), 0)

check("order rows: Rs 975 + delivery 150, paid 1027", orderTotalsRows([{ unit_price: 975, quantity: 1 }], 150, 1027), {
  subtotal: 975, discount: 98, shipping: 150, total: 1027,
})
check("order rows: no discount", orderTotalsRows([{ unit_price: 325, quantity: 2 }], 0, 650), {
  subtotal: 650, discount: 0, shipping: 0, total: 650,
})
check("order rows: never negative", orderTotalsRows([{ unit_price: 500, quantity: 1 }], 0, 520).discount, 0)

// Checkout summary rows (review finding: a promo code swallowed the Sunday row).
check("Sunday + Rs 100 code: own rows", checkoutDiscountRows({
  listedSubtotal: 975, itemSubtotal: 777, discountTotal: 198, redeem: 0, shippingDiscount: 0, hasManualPromo: true, sunday: 98, trio: 0,
}), { sunday: 98, trio: 0, offers: 0, promo: 100 })
check("Sunday only", checkoutDiscountRows({
  listedSubtotal: 975, itemSubtotal: 877, discountTotal: 98, redeem: 0, shippingDiscount: 0, hasManualPromo: false, sunday: 98, trio: 0,
}), { sunday: 98, trio: 0, offers: 0, promo: 0 })
check("Sunday + bundle", checkoutDiscountRows({
  listedSubtotal: 1300, itemSubtotal: 1080, discountTotal: 220, redeem: 0, shippingDiscount: 0, hasManualPromo: false, sunday: 120, trio: 0,
}), { sunday: 120, trio: 0, offers: 100, promo: 0 })
check("code + free delivery + rewards, no Sunday", checkoutDiscountRows({
  listedSubtotal: 1600, itemSubtotal: 1450, discountTotal: 300, redeem: 50, shippingDiscount: 150, hasManualPromo: true, sunday: 0, trio: 0,
}), { sunday: 0, trio: 0, offers: 0, promo: 100 })

// The Babe Trio (Rs 375 off three pieces listed at Rs 1,375) keeps its own row.
check("trio only", checkoutDiscountRows({
  listedSubtotal: 1375, itemSubtotal: 1000, discountTotal: 375, redeem: 0, shippingDiscount: 0, hasManualPromo: false, sunday: 0, trio: 375,
}), { sunday: 0, trio: 375, offers: 0, promo: 0 })
check("trio + Body Glue: free delivery is not an item discount", checkoutDiscountRows({
  listedSubtotal: 2025, itemSubtotal: 1650, discountTotal: 525, redeem: 0, shippingDiscount: 150, hasManualPromo: false, sunday: 0, trio: 375,
}), { sunday: 0, trio: 375, offers: 0, promo: 0 })
check("trio + a dress on a Sunday + a Rs 100 code: every row is its own", checkoutDiscountRows({
  listedSubtotal: 2350, itemSubtotal: 1777, discountTotal: 573, redeem: 0, shippingDiscount: 0, hasManualPromo: true, sunday: 98, trio: 375,
}), { sunday: 98, trio: 375, offers: 0, promo: 100 })
check("trio + another automatic offer of Rs 200", checkoutDiscountRows({
  listedSubtotal: 2350, itemSubtotal: 1775, discountTotal: 575, redeem: 0, shippingDiscount: 0, hasManualPromo: false, sunday: 0, trio: 375,
}), { sunday: 0, trio: 375, offers: 200, promo: 0 })
check("trio + rewards: points keep their own row", checkoutDiscountRows({
  listedSubtotal: 1375, itemSubtotal: 850, discountTotal: 525, redeem: 150, shippingDiscount: 0, hasManualPromo: false, sunday: 0, trio: 375,
}), { sunday: 0, trio: 375, offers: 0, promo: 0 })
check("rows never claim more than came off the items", checkoutDiscountRows({
  listedSubtotal: 1375, itemSubtotal: 1075, discountTotal: 300, redeem: 0, shippingDiscount: 0, hasManualPromo: false, sunday: 0, trio: 375,
}), { sunday: 0, trio: 300, offers: 0, promo: 0 })

if (!ok) process.exit(1)
console.log("website-sunday: all checks passed")

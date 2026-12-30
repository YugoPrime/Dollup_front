// The Babe Trio's promotions as data. Plain script:
//   node --import ./scripts/ts-resolve.mjs src/lib/babe-trio-promotion.test.ts
import { TRIO_PRODUCT_IDS } from "./babe-trio"
import {
  SUNDAY_TRIO_RULE,
  TRIO_CAMPAIGN,
  TRIO_TEST_CAMPAIGN,
  TRIO_TEST_GROUP,
  buildTrioPromotions,
  listAllPages,
  sundayRuleState,
  trioDrift,
} from "./babe-trio-promotion"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const RABBIT = ["prod_01KQPNEG4HP2VQ6AGSTZ10ZBKM", "prod_01M87DYN36ZYYK9A0TZQFSARNM"]
const BRA = ["prod_01M87DYN9B475NAZ5SBB35NPT9", "prod_01KQPNEH5137C34ZT819XTW7WD"]
const TAPE = ["prod_01KQPN0YQFEWSA0WXYAQX0N4YF"]
const WEBSITE = { attribute: "metadata.cart_type", operator: "eq", values: ["instock"] }
const inSlot = (values: string[]) => ({ attribute: "items.product.id", operator: "in", values })
const CART_RULES = [WEBSITE, inSlot(RABBIT), inSlot(BRA), inSlot(TAPE)]

// ---- the live promotions ----
const live = buildTrioPromotions()
check("names", [TRIO_CAMPAIGN, TRIO_TEST_CAMPAIGN, TRIO_TEST_GROUP], ["babe-trio", "babe-trio-test", "babe-trio-testers"])
check("campaign: no dates, so no end", live.campaign, { name: "Babe Trio", campaign_identifier: "babe-trio" })
check("three promotions", live.promotions.map((p) => p.code), ["BABE-TRIO-RABBIT", "BABE-TRIO-BRA", "BABE-TRIO-TAPE"])
check("the bra's promotion, whole", live.promotions[1], {
  code: "BABE-TRIO-BRA",
  type: "standard",
  is_automatic: true,
  status: "active",
  rules: CART_RULES,
  application_method: {
    type: "fixed",
    target_type: "items",
    allocation: "across",
    value: 125,
    currency_code: "mur",
    target_rules: [inSlot(BRA)],
  },
})
check("every one: website carts only + all three slots in the bag", live.promotions.map((p) => p.rules), [CART_RULES, CART_RULES, CART_RULES])
check("Rs 100 + 125 + 150 = Rs 375", live.promotions.map((p) => p.application_method.value), [100, 125, 150])
check("each takes its amount off its own slot only", live.promotions.map((p) => p.application_method.target_rules), [
  [inSlot(RABBIT)], [inSlot(BRA)], [inSlot(TAPE)],
])
check("all in rupees, fixed, spread over the slot's lines", [...new Set(live.promotions.map((p) => {
  const m = p.application_method
  return `${m.type}/${m.target_type}/${m.allocation}/${m.currency_code}`
}))], ["fixed/items/across/mur"])

// ---- tester copies ----
const test = buildTrioPromotions({ testerGroupId: "cusgroup_T", startsAt: "2027-01-05T10:00:00+04:00", endsAt: "2027-01-05T11:30:00+04:00" })
check("test campaign has its window", test.campaign, {
  name: "Babe Trio TEST",
  campaign_identifier: "babe-trio-test",
  starts_at: "2027-01-05T10:00:00+04:00",
  ends_at: "2027-01-05T11:30:00+04:00",
})
check("test codes", test.promotions.map((p) => p.code), ["BABE-TRIO-RABBIT-TEST", "BABE-TRIO-BRA-TEST", "BABE-TRIO-TAPE-TEST"])
check("test copies: testers only", test.promotions.map((p) => p.rules), Array(3).fill([
  ...CART_RULES,
  { attribute: "customer.groups.id", operator: "in", values: ["cusgroup_T"] },
]))
check("same discount as the live ones", test.promotions.map((p) => p.application_method), live.promotions.map((p) => p.application_method))

// ---- Website Sunday leaves the trio out ----
check("the rule", SUNDAY_TRIO_RULE, { attribute: "items.product.id", operator: "ne", values: TRIO_PRODUCT_IDS })
const toys = { attribute: "items.product.categories.id", operator: "ne", values: [{ value: "pcat_toys" }] }
const asLive = (values: string[]) => ({ attribute: "items.product.id", operator: "ne", values: values.map((value) => ({ id: "x", value })) })
check("live rule in place (the admin API wraps values)", sundayRuleState([toys, asLive([...TRIO_PRODUCT_IDS].reverse())]), "ok")
check("not there yet", sundayRuleState([toys]), "missing")
check("other products in it", sundayRuleState([toys, asLive([...RABBIT, ...TAPE])]), "different")
check("nothing readable", [sundayRuleState(null), sundayRuleState(undefined)], ["missing", "missing"])

// ---- do the live promotions match? ----
const wrap = (p: (typeof live.promotions)[number]) => ({
  ...p,
  rules: p.rules.map((r) => ({ ...r, values: r.values.map((value) => ({ value })) })),
  application_method: {
    ...p.application_method,
    target_rules: p.application_method.target_rules.map((r) => ({ ...r, values: r.values.map((value) => ({ value })) })),
  },
})
const inShop = live.promotions.map(wrap)
check("a matching shop: nothing to report", trioDrift(inShop, live.promotions), [])
check("none created", trioDrift([], live.promotions), ["BABE-TRIO-RABBIT: not found", "BABE-TRIO-BRA: not found", "BABE-TRIO-TAPE: not found"])
check("a changed amount is named", trioDrift([inShop[0], { ...inShop[1], application_method: { ...inShop[1].application_method, value: 200 } }, inShop[2]], live.promotions), [
  "BABE-TRIO-BRA: discount differs",
])
check("a lost website rule is named", trioDrift([{ ...inShop[0], rules: inShop[0].rules.slice(1) }, inShop[1], inShop[2]], live.promotions), [
  "BABE-TRIO-RABBIT: rules differ",
])
check("switched off, or no longer automatic", trioDrift([inShop[0], inShop[1], { ...inShop[2], status: "inactive" }], live.promotions), [
  "BABE-TRIO-TAPE: not active",
])
check("amounts come back as strings from some routes", trioDrift(inShop.map((p) => ({ ...p, application_method: { ...p.application_method, value: String(p.application_method.value) } })), live.promotions), [])

// ---- reading the shop: every page, not the first one ----
// The shop holds hundreds of promotions (each abandoned-cart email makes one): the trio's must be found past page 1.
const rows = Array.from({ length: 250 }, (_, i) => `promo-${i}`)
const calls: number[] = []
const page = async (offset: number, limit: number) => { calls.push(offset); return rows.slice(offset, offset + limit) }
check("250 rows, 100 a page: all of them", (await listAllPages(page)).length, 250)
check("...asked page after page", calls, [0, 100, 200])
check("a full last page: one more look, then stop", (await listAllPages(async (o, l) => rows.slice(0, 200).slice(o, o + l))).length, 200)
check("nothing in the shop", await listAllPages(async () => []), [])
let looped = ""
try { await listAllPages(async (_o, l) => rows.slice(0, l)) } catch (e) { looped = e instanceof Error ? e.message : String(e) }
check("a server that ignores the offset is an error, not an endless loop", looped, "The shop keeps answering with the same page: stopped reading.")

if (ok) console.log("ALL PASS")
else process.exit(1)

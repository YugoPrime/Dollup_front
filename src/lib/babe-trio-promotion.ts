// The Babe Trio's price in Medusa, as data (spec docs/superpowers/specs/2026-12-31-babe-trio-design.md).
// Three automatic promotions, one per slot. Each needs a website cart with all three slots in it, and takes its
// own amount off its own slot's lines, so every bag line stays in whole rupees (Rs 275 + 325 + 400 = Rs 1,000).
// One Rs 375 promotion spread over the three lines would leave cents on them.
// Pure: scripts/babe-trio-promotion.ts sends it.
import { WEBSITE_RULE, type PromotionRule } from "./advent-promotions"
import { TRIO_PRODUCT_IDS, TRIO_SLOTS } from "./babe-trio"

export const TRIO_CAMPAIGN = "babe-trio"
export const TRIO_TEST_CAMPAIGN = "babe-trio-test"
export const TRIO_TEST_GROUP = "babe-trio-testers"

/**
 * Website Sunday's second target rule: the trio's products get no 10%, so the trio never drops under Rs 1,000 on a
 * Sunday. The backend keeps the same rule in desiredApplicationMethod (src/lib/website-sunday.ts in dollup-medusa).
 */
export const SUNDAY_TRIO_RULE: PromotionRule = { attribute: "items.product.id", operator: "ne", values: TRIO_PRODUCT_IDS }

export type TrioPromotion = {
  code: string
  type: "standard"
  is_automatic: true
  status: "active"
  rules: PromotionRule[]
  application_method: {
    type: "fixed"
    target_type: "items"
    allocation: "across"
    value: number
    currency_code: "mur"
    target_rules: PromotionRule[]
  }
}
export type TrioCampaign = { name: string; campaign_identifier: string; starts_at?: string; ends_at?: string }

const slotRule = (ids: readonly string[]): PromotionRule => ({ attribute: "items.product.id", operator: "in", values: [...ids] })

/** The live campaign and promotions; with `test`, copies only a tester group gets, inside a short window. */
export function buildTrioPromotions(test?: { testerGroupId: string; startsAt: string; endsAt: string }): {
  campaign: TrioCampaign
  promotions: TrioPromotion[]
} {
  // Every rule must hold: a website cart, and at least one product of each slot in it.
  const rules: PromotionRule[] = [WEBSITE_RULE, ...TRIO_SLOTS.map((s) => slotRule(s.productIds))]
  if (test) rules.push({ attribute: "customer.groups.id", operator: "in", values: [test.testerGroupId] })
  return {
    campaign: test
      ? { name: "Babe Trio TEST", campaign_identifier: TRIO_TEST_CAMPAIGN, starts_at: test.startsAt, ends_at: test.endsAt }
      : { name: "Babe Trio", campaign_identifier: TRIO_CAMPAIGN },
    promotions: TRIO_SLOTS.map((slot) => ({
      code: test ? `${slot.code}-TEST` : slot.code,
      type: "standard",
      is_automatic: true,
      status: "active",
      rules,
      application_method: {
        type: "fixed",
        target_type: "items",
        // Spread over the slot's lines: once per order, whatever the quantity.
        allocation: "across",
        value: slot.off,
        currency_code: "mur",
        target_rules: [slotRule(slot.productIds)],
      },
    })),
  }
}

// ---- reading what the shop has (the admin API wraps each rule value in an object) ----

type Loose = Record<string, unknown>
const obj = (v: unknown): Loose => (v && typeof v === "object" ? (v as Loose) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const ruleValues = (rule: unknown): string[] =>
  arr(obj(rule).values).map((v) => (typeof v === "string" ? v : String(obj(v).value ?? "")))
const ruleKey = (rule: unknown): string =>
  `${String(obj(rule).attribute)}|${String(obj(rule).operator)}|${ruleValues(rule).sort().join(",")}`
const sameRules = (a: unknown, b: unknown): boolean =>
  arr(a).map(ruleKey).sort().join(";") === arr(b).map(ruleKey).sort().join(";")

/** Is the trio rule on the live Website Sunday promotion's target rules? */
export function sundayRuleState(targetRules: unknown): "ok" | "missing" | "different" {
  const rule = arr(targetRules).find((r) => obj(r).attribute === SUNDAY_TRIO_RULE.attribute && obj(r).operator === "ne")
  if (!rule) return "missing"
  return ruleKey(rule) === ruleKey(SUNDAY_TRIO_RULE) ? "ok" : "different"
}

/** What differs between the shop's trio promotions and the ones wanted. Empty: all good. */
export function trioDrift(live: readonly unknown[], want: readonly TrioPromotion[]): string[] {
  const problems: string[] = []
  for (const w of want) {
    const found = live.map(obj).find((p) => p.code === w.code)
    if (!found) { problems.push(`${w.code}: not found`); continue }
    if (found.status !== "active" || found.is_automatic !== true) problems.push(`${w.code}: not active`)
    if (!sameRules(found.rules, w.rules)) problems.push(`${w.code}: rules differ`)
    const am = obj(found.application_method)
    const wm = w.application_method
    const sameMethod =
      am.type === wm.type &&
      am.target_type === wm.target_type &&
      am.allocation === wm.allocation &&
      Number(am.value) === wm.value &&
      String(am.currency_code ?? "").toLowerCase() === wm.currency_code &&
      sameRules(am.target_rules, wm.target_rules)
    if (!sameMethod) problems.push(`${w.code}: discount differs`)
  }
  return problems
}

/**
 * Every row of a paged list, page after page. The shop holds hundreds of promotions (each abandoned-cart email
 * makes one), so the first page alone can miss the trio's: a "not found" or a "nothing to delete" would then be wrong.
 * `fetchPage` must return rows in a stable order (ask the API for `order=id`).
 */
export async function listAllPages<T>(fetchPage: (offset: number, limit: number) => Promise<T[]>, limit = 100): Promise<T[]> {
  const out: T[] = []
  let first: string | null = null
  for (let offset = 0; ; offset += limit) {
    const rows = await fetchPage(offset, limit)
    const head = rows.length ? JSON.stringify(rows[0]) : null
    if (offset > 0 && head !== null && head === first) throw new Error("The shop keeps answering with the same page: stopped reading.")
    if (offset === 0) first = head
    out.push(...rows)
    if (rows.length < limit) return out
  }
}

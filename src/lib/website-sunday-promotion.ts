// Tester-only copy of the Website Sunday promotion, for a live check on a
// weekday (spec 2026-12-14, timeline "Fri 18 Dec: live test"). Same rules and
// discount as the backend's live WEBSITE-SUNDAY (src/lib/website-sunday.ts in
// dollup-medusa), plus a tester customer-group rule and a short window.
// Pure: scripts/website-sunday-test.ts sends it.
import { WEBSITE_RULE, type PromotionRule } from "./advent-promotions"
import { SUNDAY_TRIO_RULE } from "./babe-trio-promotion"
import { WEBSITE_SUNDAY } from "./website-sunday"

export const SUNDAY_TEST_CODE = "WEBSITE-SUNDAY-TEST-1"
export const SUNDAY_TEST_CAMPAIGN = "website-sunday-test"
export const SUNDAY_TEST_GROUP = "website-sunday-testers"

export function buildSundayTestCopy(args: {
  toysCategoryId: string
  testerGroupId: string
  startsAt: string
  endsAt: string
}): {
  campaign: { name: string; campaign_identifier: string; starts_at: string; ends_at: string }
  promotion: Record<string, unknown> & { code: string; rules: PromotionRule[] }
} {
  return {
    campaign: {
      name: "Website Sunday TEST",
      campaign_identifier: SUNDAY_TEST_CAMPAIGN,
      starts_at: args.startsAt,
      ends_at: args.endsAt,
    },
    promotion: {
      code: SUNDAY_TEST_CODE,
      type: "standard",
      is_automatic: true,
      status: "active",
      rules: [WEBSITE_RULE, { attribute: "customer.groups.id", operator: "in", values: [args.testerGroupId] }],
      application_method: {
        type: "percentage",
        target_type: "items",
        allocation: "across",
        value: WEBSITE_SUNDAY.percent,
        // As the live one: no toys, and none of the Babe Trio's products.
        target_rules: [
          { attribute: "items.product.categories.id", operator: "ne", values: [args.toysCategoryId] },
          SUNDAY_TRIO_RULE,
        ],
      },
    },
  }
}

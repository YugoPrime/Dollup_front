// Tester copy of the Website Sunday promotion. Plain script: `npx tsx src/lib/website-sunday-promotion.test.ts`.
import { SUNDAY_TEST_CODE, buildSundayTestCopy } from "./website-sunday-promotion"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const copy = buildSundayTestCopy({
  toysCategoryId: "pcat_toys",
  testerGroupId: "cusgroup_T",
  startsAt: "2026-12-18T10:00:00+04:00",
  endsAt: "2026-12-18T11:30:00+04:00",
})
check("code", SUNDAY_TEST_CODE, "WEBSITE-SUNDAY-TEST-1")
check("campaign", copy.campaign, {
  name: "Website Sunday TEST",
  campaign_identifier: "website-sunday-test",
  starts_at: "2026-12-18T10:00:00+04:00",
  ends_at: "2026-12-18T11:30:00+04:00",
})
check("promotion = the live one + tester group", copy.promotion, {
  code: "WEBSITE-SUNDAY-TEST-1",
  type: "standard",
  is_automatic: true,
  status: "active",
  rules: [
    { attribute: "metadata.cart_type", operator: "eq", values: ["instock"] },
    { attribute: "customer.groups.id", operator: "in", values: ["cusgroup_T"] },
  ],
  application_method: {
    type: "percentage",
    target_type: "items",
    allocation: "across",
    value: 10,
    target_rules: [{ attribute: "items.product.categories.id", operator: "ne", values: ["pcat_toys"] }],
  },
})

if (!ok) process.exit(1)
console.log("website-sunday-promotion: all checks passed")

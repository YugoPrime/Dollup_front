// Private links stay out of analytics. Plain script: `npx tsx src/lib/private-links.test.ts`.
import { readFileSync } from "node:fs"
import { isPrivateLinkPath, PRIVATE_LINK_PREFIXES, withoutPrivateToken } from "./private-links"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const T = "q3L0m_Xb-9fK2xYzA1b2C3d4E5f6G7h8"
check("review link", isPrivateLinkPath(`/review/${T}`), true)
check("voucher link", isPrivateLinkPath(`/gift-voucher/${T}`), true)
check("the page that sells vouchers is public", isPrivateLinkPath("/gift-voucher"), false)
check("prefix without a token", [isPrivateLinkPath("/review/"), isPrivateLinkPath("/gift-voucher/")], [false, false])
check("other pages", [isPrivateLinkPath("/shop"), isPrivateLinkPath("/reviews/x")], [false, false])

check("strips a voucher token", withoutPrivateToken(`https://dollupboutique.com/gift-voucher/${T}?buyer=1`), "https://dollupboutique.com/gift-voucher")
check("strips a review token", withoutPrivateToken(`https://dollupboutique.com/review/${T}?x=1`), "https://dollupboutique.com/review")
check("other pages unchanged", withoutPrivateToken("https://dollupboutique.com/shop?q=red"), "https://dollupboutique.com/shop?q=red")
check("undefined", withoutPrivateToken(undefined), undefined)
check("unparseable", withoutPrivateToken("not a url"), undefined)

// The inline script can't import the list, so make sure it names every prefix.
const inline = readFileSync("src/components/analytics/TagManager.tsx", "utf8")
for (const p of PRIVATE_LINK_PREFIXES) check(`TagManager skips ${p}`, inline.includes(`location.pathname.indexOf('${p}') === 0`), true)

console.log(ok ? "ALL PASS" : "SOME FAILED")
if (!ok) process.exit(1)

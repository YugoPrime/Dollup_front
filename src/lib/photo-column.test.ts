// Covers the phone product page's photo column: when it shows and how big the
// small photos are. Same plain-script style as sale-listing.test.ts — run with
// `npx tsx src/lib/photo-column.test.ts`.
import { photoColumnLayout } from "./photo-column"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// No column when there is nothing else to see.
check("0 photos", photoColumnLayout(0).show, false)
check("1 photo", photoColumnLayout(1).show, false)

// Most pieces: front, back, real photo.
check("2 photos", photoColumnLayout(2), { show: true, thumbW: 52, thumbH: 66, gap: 10 })
check("3 photos", photoColumnLayout(3), { show: true, thumbW: 52, thumbH: 66, gap: 10 })

// 4 or more: smaller, so the column stays above the dress name.
check("4 photos", photoColumnLayout(4), { show: true, thumbW: 44, thumbH: 56, gap: 8 })
check("7 photos", photoColumnLayout(7), { show: true, thumbW: 44, thumbH: 56, gap: 8 })

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

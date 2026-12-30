// Covers the free-postage window and the post-break delivery dates in
// checkout.ts. Same plain-script style as preorder-checkout.test.ts — run with
// `npx tsx src/lib/checkout-free-postage.test.ts`.
//
// The fixtures are written in UTC on purpose: the whole point of these helpers
// is that they normalise any clock to the Mauritius (UTC+4) calendar day.
import {
  breakNoticeActive,
  earliestDeliveryDate,
  freePostageActive,
  isValidDeliveryDate,
  nextValidDeliveryDates,
  qualifiesForFreePostage,
} from "./checkout"

const launchMorning = new Date("2026-10-18T07:00:00Z")  // Sun 18 Oct, 11:00 MU
const launchAfternoon = new Date("2026-10-18T09:00:00Z") // Sun 18 Oct, 13:00 MU
const tuesdayMorning = new Date("2026-10-20T06:00:00Z") // Tue 20 Oct, MU morning

// The offer: 1 to 12 Jan 2027, Mauritius calendar days.
const dayBefore = new Date("2026-12-31T19:59:00Z")      // 23:59 MU on 31 Dec
const firstMinute = new Date("2026-12-31T20:00:00Z")    // 00:00 MU on 1 Jan
const midOffer = new Date("2027-01-06T08:00:00Z")       // Wed 6 Jan, 12:00 MU
const lastMuMinute = new Date("2027-01-12T19:59:00Z")   // 23:59 MU on 12 Jan
const firstMuMinute = new Date("2027-01-12T20:00:00Z")  // 00:00 MU on 13 Jan

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// On from MU midnight on 1 Jan through the whole of 12 Jan, off at MU midnight:
// the same instants the FREEPOSTAGE campaign in Medusa starts
// (2026-12-31T20:00:00Z) and ends (2027-01-12T20:00:00Z, not included).
check("offer off 23:59 MU on 31 Dec", freePostageActive(dayBefore), false)
check("offer on 00:00 MU on 1 Jan", freePostageActive(firstMinute), true)
check("offer on mid-way", freePostageActive(midOffer), true)
check("offer on 23:59 MU on 12 Jan", freePostageActive(lastMuMinute), true)
check("offer off 00:00 MU on 13 Jan", freePostageActive(firstMuMinute), false)
check("October's offer stays over", freePostageActive(launchMorning), false)

// The break notice starts 12 hours before the offer and ends a day after it.
// In both gaps the bar and the card show, and must not say postage is free:
// Medusa charges Rs 70 then.
for (const [label, at] of [
  ["31 Dec 12:00 MU", new Date("2026-12-31T08:00:00Z")],
  ["31 Dec 23:59 MU", dayBefore],
  ["13 Jan 00:00 MU", firstMuMinute],
  ["13 Jan 23:59 MU", new Date("2027-01-13T19:59:00Z")],
] as const) {
  check(`notice on, ${label}`, breakNoticeActive(at), true)
  check(`offer off, ${label}`, freePostageActive(at), false)
}
check("notice and offer both on, 6 Jan", [breakNoticeActive(midOffer), freePostageActive(midOffer)], [true, true])

// Matched on the Medusa option NAME, so pin the names configured in
// production. Only plain postage is free; Express and Rodrigues stay paid.
const FREE = ["Registered Postage", "Postage (Pre-Order)"]
const PAID = [
  "Express Postage",
  "Express Postage (Pre-Order)",
  "Rodrigues Postage",
  "Rodrigues Postage (Pre-Order)",
  "Home/Office Delivery",
  "Home delivery (Pre-Order)",
  "Pick Up Pereybere",
]
check(
  "free during the offer",
  FREE.map((n) => qualifiesForFreePostage(n, midOffer)),
  FREE.map(() => true),
)
check(
  "paid during the offer",
  PAID.map((n) => qualifiesForFreePostage(n, midOffer)),
  PAID.map(() => false),
)
check(
  "postage still paid the day before the offer",
  FREE.map((n) => qualifiesForFreePostage(n, dayBefore)),
  FREE.map(() => false),
)
check(
  "postage paid again after the offer",
  FREE.map((n) => qualifiesForFreePostage(n, firstMuMinute)),
  FREE.map(() => false),
)

// The break is over: the next available day is offered again. Sunday 18 Oct
// has no courier pickup, so even before noon that is Tuesday 20 Oct.
check("sunday morning waits for monday's pickup", earliestDeliveryDate(launchMorning, false, 12), "2026-10-20")
check("quick-pick chips", nextValidDeliveryDates(3, launchMorning, false, 12), [
  "2026-10-20",
  "2026-10-21",
  "2026-10-22",
])
check("monday rejected on a sunday", isValidDeliveryDate("2026-10-19", launchMorning, false, 12), false)
check("same day still rejected", isValidDeliveryDate("2026-10-18", launchMorning, false, 12), false)
check("after cutoff skips a day", earliestDeliveryDate(launchAfternoon, false, 12), "2026-10-20")
check("sunday pickup moves to monday", earliestDeliveryDate(launchMorning, true, 12), "2026-10-19")
check("weekday cutoff rule", earliestDeliveryDate(tuesdayMorning, false, 12), "2026-10-21")
check("same-day pickup on a weekday", earliestDeliveryDate(tuesdayMorning, true, 12), "2026-10-20")

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

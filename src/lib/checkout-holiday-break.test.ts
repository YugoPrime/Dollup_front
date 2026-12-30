// Holiday break, 31 Dec 2026 – 13 Jan 2027, in checkout.ts: the blocked
// dates, the 31 Dec "until 12:00" pick-up, the notice window, the date hint,
// the typed-date message and the /shipping rate lines. Same plain-script
// style as checkout-weekend.test.ts — run with
// `npx tsx src/lib/checkout-holiday-break.test.ts`.
//
// `at` builds a Mauritius wall-clock time (UTC+4), so every fixture reads as
// the time a customer in Mauritius would see.
import {
  BREAK_ETA_LINE,
  breakDateHint,
  breakDateNote,
  breakDateRejection,
  breakNoticeActive,
  breakTimeframe,
  earliestDeliveryDate,
  inStockShipsLine,
  isValidDeliveryDate,
  nextValidDeliveryDates,
} from "./checkout"

const at = (ymd: string, muHour: number, muMin = 0) => {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d, muHour - 4, muMin))
}

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// Home delivery around the 30 Dec cutoff (Telegram cutoff 15)
check("30 Dec 14:59 home", earliestDeliveryDate(at("2026-12-30", 14, 59), false, 15), "2026-12-31")
check("30 Dec 15:00 home", earliestDeliveryDate(at("2026-12-30", 15), false, 15), "2027-01-14")

// Pick-up on the last half-day
check("30 Dec 20:00 pick-up chips", nextValidDeliveryDates(3, at("2026-12-30", 20), true, 15), ["2026-12-30", "2026-12-31", "2027-01-13"])
check("31 Dec pick-up note", breakDateNote("2026-12-31", true), "until 12:00")
check("31 Dec home note", breakDateNote("2026-12-31", false), null)
check("13 Jan pick-up note", breakDateNote("2027-01-13", true), null)
check("31 Dec 09:00 pick-up", earliestDeliveryDate(at("2026-12-31", 9), true, 15), "2027-01-13")
check("31 Dec 09:00 rejects 31 Dec pick-up", isValidDeliveryDate("2026-12-31", at("2026-12-31", 9), true, 15), false)

// 12 Jan
check("12 Jan pick-up", earliestDeliveryDate(at("2027-01-12", 10), true, 12), "2027-01-13")
check("12 Jan home", earliestDeliveryDate(at("2027-01-12", 10), false, 12), "2027-01-14")

// Typed dates (28 Dec 10:00, cutoff 15)
const d28 = at("2026-12-28", 10)
check("typed 2 Jan home", isValidDeliveryDate("2027-01-02", d28, false, 15), false)
check("typed 13 Jan home", isValidDeliveryDate("2027-01-13", d28, false, 15), false)
check("typed 13 Jan pick-up", isValidDeliveryDate("2027-01-13", d28, true, 15), true)
check("typed 14 Jan home", isValidDeliveryDate("2027-01-14", d28, false, 15), true)
check("typed 31 Dec home", isValidDeliveryDate("2026-12-31", d28, false, 15), true)
check("typed Sun 17 Jan", isValidDeliveryDate("2027-01-17", at("2027-01-14", 10), false, 12), false)

// Unchanged outside the break
check("28 Dec chips", nextValidDeliveryDates(3, d28, false, 15), ["2026-12-29", "2026-12-30", "2026-12-31"])
check("15 Jan home", earliestDeliveryDate(at("2027-01-15", 10), false, 12), "2027-01-16")
check("15 Jan pick-up", earliestDeliveryDate(at("2027-01-15", 10), true, 12), "2027-01-15")

// Notice window: 31 Dec 12:00 to 13 Jan 23:59 MU
check("notice 31 Dec 11:59", breakNoticeActive(at("2026-12-31", 11, 59)), false)
check("notice 31 Dec 12:00", breakNoticeActive(at("2026-12-31", 12)), true)
check("notice 13 Jan 23:59", breakNoticeActive(at("2027-01-13", 23, 59)), true)
check("notice 14 Jan 00:00", breakNoticeActive(at("2027-01-14", 0)), false)

// Date hint: only when the break changes the quick-pick dates
check("hint 28 Dec", breakDateHint(d28, false, 15), null)
check("hint 29 Dec late", breakDateHint(at("2026-12-29", 16), false, 15), "We're on a break 1–13 Jan: deliveries restart Thu 14 Jan. Closed Sundays.")
check("hint 30 Dec 15:00", breakDateHint(at("2026-12-30", 15), false, 15), "We're on a break 1–13 Jan: first delivery Thu 14 Jan. Closed Sundays.")
check("hint pick-up 30 Dec 20:00", breakDateHint(at("2026-12-30", 20), true, 15), "We're on a break from 31 Dec 12:00: pick-up reopens Wed 13 Jan. Closed Sundays.")
check("hint pick-up 31 Dec", breakDateHint(at("2026-12-31", 9), true, 15), "We're on a break: pick-up reopens Wed 13 Jan. Closed Sundays.")
check("hint 14 Jan", breakDateHint(at("2027-01-14", 10), false, 12), null)

// Message for a typed date inside the break
check("reject home 2 Jan", breakDateRejection("2027-01-02", d28, false), "We're on a break 1–13 Jan: the first delivery date is Thu 14 Jan.")
check("reject pick-up 5 Jan", breakDateRejection("2027-01-05", d28, true), "We're on a break: pick-up reopens Wed 13 Jan.")
check("reject 31 Dec pick-up on 31 Dec", breakDateRejection("2026-12-31", at("2026-12-31", 9), true), "We're on a break: pick-up reopens Wed 13 Jan.")
check("no reject 14 Jan", breakDateRejection("2027-01-14", d28, false), null)

// /shipping rate lines
check("timeframe home in window", breakTimeframe("home", at("2026-12-31", 12)), "From Thu 14 Jan")
check("timeframe pickup in window", breakTimeframe("pickup", at("2026-12-31", 12)), "From Wed 13 Jan")
check("timeframe home before", breakTimeframe("home", at("2026-12-31", 11, 59)), null)
// Postage goes out with pick-up on Wed 13 Jan (Rahvi, 31 Dec)
check("timeframe post", breakTimeframe("postRegular", at("2027-01-02", 10)), "From Wed 13 Jan")
check("timeframe express", breakTimeframe("postExpress", at("2027-01-02", 10)), "From Wed 13 Jan")
check("timeframe post before", breakTimeframe("postRegular", at("2026-12-31", 11, 59)), null)
check("timeframe unknown key", breakTimeframe("rodrigues", at("2027-01-02", 10)), null)

// Product page and /shipping line
check("eta line", BREAK_ETA_LINE, "We're on a little break: pick-up & postage from Wed 13 Jan, home delivery from Thu 14 Jan.")

// Desktop product page stock line (ProductBuy)
check("ships line 31 Dec 13:00", inStockShipsLine(at("2026-12-31", 13)), "In stock · Ships from Wed 13 Jan")
check("ships line 31 Dec 11:59", inStockShipsLine(at("2026-12-31", 11, 59)), "In stock · Ships in 1-2 days")
check("ships line 14 Jan 00:00", inStockShipsLine(at("2027-01-14", 0)), "In stock · Ships in 1-2 days")

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

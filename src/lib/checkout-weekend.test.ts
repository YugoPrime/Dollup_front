// Weekend delivery dates in checkout.ts. The courier collects at the cutoff
// Monday to Saturday (never Sunday) and delivers the next day (never Sunday).
// Same plain-script style as checkout-free-postage.test.ts — run with
// `npx tsx src/lib/checkout-weekend.test.ts`.
//
// Fixtures are UTC on purpose: MU is UTC+4, so 06:00Z = 10:00 MU, 09:00Z = 13:00 MU.
import { earliestDeliveryDate, isValidDeliveryDate, nextValidDeliveryDates } from "./checkout"

// Week of 30 Nov – 6 Dec 2026 (Mon 30 Nov).
const at = (ymd: string, muHour: number) =>
  new Date(`${ymd}T${String(muHour - 4).padStart(2, "0")}:00:00Z`)

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// Weekdays: before the cutoff = tomorrow, after = the day after.
check("wed before noon", earliestDeliveryDate(at("2026-12-02", 10), false, 12), "2026-12-03")
check("wed after noon", earliestDeliveryDate(at("2026-12-02", 13), false, 12), "2026-12-04")
check("wed 1pm with cutoff pushed to 2pm", earliestDeliveryDate(at("2026-12-02", 13), false, 14), "2026-12-03")

// Friday: before = Saturday; after rides Saturday's pickup, no Sunday delivery → Monday.
check("fri before noon", earliestDeliveryDate(at("2026-12-04", 10), false, 12), "2026-12-05")
check("fri after noon", earliestDeliveryDate(at("2026-12-04", 13), false, 12), "2026-12-07")

// Saturday: before = Saturday's pickup → Monday; after waits for Monday's pickup → Tuesday.
check("sat before noon", earliestDeliveryDate(at("2026-12-05", 10), false, 12), "2026-12-07")
check("sat after noon", earliestDeliveryDate(at("2026-12-05", 13), false, 12), "2026-12-08")
check("sat 2pm with cutoff pushed to 3pm", earliestDeliveryDate(at("2026-12-05", 14), false, 15), "2026-12-07")
check("sat after noon rejects monday", isValidDeliveryDate("2026-12-07", at("2026-12-05", 13), false, 12), false)

// Sunday: no pickup at all, whatever the time or stored cutoff → Tuesday.
check("sun 10am", earliestDeliveryDate(at("2026-12-06", 10), false, 12), "2026-12-08")
check("sun 10am, stale 3pm cutoff", earliestDeliveryDate(at("2026-12-06", 10), false, 15), "2026-12-08")
check("sun after noon", earliestDeliveryDate(at("2026-12-06", 13), false, 12), "2026-12-08")
check("sun rejects monday", isValidDeliveryDate("2026-12-07", at("2026-12-06", 10), false, 12), false)
check("sun accepts tuesday", isValidDeliveryDate("2026-12-08", at("2026-12-06", 10), false, 12), true)
check("sun quick-pick chips", nextValidDeliveryDates(3, at("2026-12-06", 10), false, 12), [
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
])

// Pickup at Pereybere is unchanged: same day OK, Sunday moves to Monday.
check("sat pickup same day", earliestDeliveryDate(at("2026-12-05", 13), true, 12), "2026-12-05")
check("sun pickup → monday", earliestDeliveryDate(at("2026-12-06", 10), true, 12), "2026-12-07")

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

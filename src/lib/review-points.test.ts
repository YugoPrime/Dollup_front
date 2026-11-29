// Covers the review page's points line and submit steps. Run with `npx tsx src/lib/review-points.test.ts`.
import { pointsLine, reviewCapError, submitPlan } from "./review-points"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const pick = (r: { now: number; pending: number }) => ({ now: r.now, pending: r.pending })

// pointsLine: photo order
check("photo order, words + 2 photos", pointsLine("photo", true, 2), {
  now: 25,
  pending: 50,
  text: "+25 for your words now · +50 for your 2 photos once we've checked them",
})
check("photo order, 1 photo, no words", pick(pointsLine("photo", false, 1)), { now: 0, pending: 25 })
check("1 photo reads singular", pointsLine("photo", false, 1).text, "+25 for your photo once we've checked it")
check("photo order, 7 photos -> capped at 5", pick(pointsLine("photo", true, 7)), { now: 25, pending: 125 })
check("photo order, nothing yet", pick(pointsLine("photo", false, 0)), { now: 0, pending: 0 })

// pointsLine: words-only orders
check("words order, words", pick(pointsLine("words", true, 0)), { now: 50, pending: 0 })
check("words order text", pointsLine("words", true, 0).text, "+50 for your words now")
check("private order, words", pick(pointsLine("private", true, 0)), { now: 50, pending: 0 })
check("private order ignores photos", pick(pointsLine("private", true, 3)), { now: 50, pending: 0 })
check("words order, no words yet", pick(pointsLine("words", false, 0)), { now: 0, pending: 0 })

// submitPlan: what runs on Send, in order
check("signed in skips sign-up", submitPlan({ signedIn: true, mode: "register" }), ["upload", "submit"])
check("signed in, login mode", submitPlan({ signedIn: true, mode: "login" }), ["upload", "submit"])
check("guest, login mode", submitPlan({ signedIn: false, mode: "login" }), ["login", "upload", "submit"])
check("guest, register mode", submitPlan({ signedIn: false, mode: "register" }), ["register", "upload", "submit"])

// reviewCapError: same limits and messages as the backend
check("5 photos ok", reviewCapError(5, 100), null)
check("6 photos", reviewCapError(6, 100), "You can add up to 5 photos.")
check("2000 chars ok", reviewCapError(1, 2000), null)
check("2001 chars", reviewCapError(0, 2001), "Please keep your review under 2000 characters.")

if (!ok) process.exit(1)
console.log("review-points: all checks passed")

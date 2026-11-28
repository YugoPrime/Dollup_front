// Covers the review-link return path and the token-free URL helper. Run with `npx tsx src/lib/review-return.test.ts`.
import {
  REVIEW_RETURN_TTL_MS,
  isReviewPath,
  readReviewReturn,
  reviewReturnValue,
  withoutReviewToken,
} from "./review-return"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const NOW = 1_800_000_000_000
const TOKEN = "q3L0m_Xb-9fK2xYzA1b2C3d4E5f6G7h8I9j0K1l2M3n"

// isReviewPath
check("review path", isReviewPath(`/review/${TOKEN}`), true)
check("bare /review", isReviewPath("/review"), false)
check("/review/ with no token", isReviewPath("/review/"), false)
check("/reviews/x is another page", isReviewPath("/reviews/x"), false)
check("other page", isReviewPath("/shop"), false)

// reviewReturnValue: only same-site /review/<token> paths are stored
check("stores a review path", reviewReturnValue(`/review/${TOKEN}`, NOW), JSON.stringify({ path: `/review/${TOKEN}`, at: NOW }))
check("refuses another page", reviewReturnValue("/account", NOW), null)
check("refuses protocol-relative", reviewReturnValue("//evil.com/review/x", NOW), null)
check("refuses absolute URL", reviewReturnValue("https://evil.com/review/x", NOW), null)
check("refuses backslash", reviewReturnValue("/review/x\\..\\..\\evil", NOW), null)

// readReviewReturn: valid, unexpired, review-only
const stored = reviewReturnValue(`/review/${TOKEN}`, NOW)
check("fresh -> path", readReviewReturn(stored, NOW + 60_000), `/review/${TOKEN}`)
check("just inside 2 h", readReviewReturn(stored, NOW + REVIEW_RETURN_TTL_MS), `/review/${TOKEN}`)
check("expired after 2 h", readReviewReturn(stored, NOW + REVIEW_RETURN_TTL_MS + 1), null)
check("from the future -> null", readReviewReturn(stored, NOW - 10 * 60_000), null)
check("null -> null", readReviewReturn(null, NOW), null)
check("garbage -> null", readReviewReturn("{not json", NOW), null)
check("tampered path -> null", readReviewReturn(JSON.stringify({ path: "//evil.com", at: NOW }), NOW), null)
check("other page -> null", readReviewReturn(JSON.stringify({ path: "/account", at: NOW }), NOW), null)
check("missing at -> null", readReviewReturn(JSON.stringify({ path: `/review/${TOKEN}` }), NOW), null)
check("2 h ttl", REVIEW_RETURN_TTL_MS, 2 * 60 * 60 * 1000)

// withoutReviewToken: never let a token reach analytics
check("strips the token", withoutReviewToken(`https://dollupboutique.com/review/${TOKEN}?x=1`), "https://dollupboutique.com/review")
check("other pages unchanged", withoutReviewToken("https://dollupboutique.com/shop?q=red"), "https://dollupboutique.com/shop?q=red")
check("undefined stays undefined", withoutReviewToken(undefined), undefined)
check("unparseable -> undefined", withoutReviewToken("not a url"), undefined)

if (!ok) process.exit(1)
console.log("review-return: all checks passed")

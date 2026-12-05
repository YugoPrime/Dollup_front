// Covers festive-hero.ts: when the homepage shows "The Festive Collection"
// (look B), where its button goes, the /shop heading for the collection tag,
// and the dresses-first hero tiles. Same plain-script style as
// sale-spotlight.test.ts — run with `npx tsx src/lib/festive-hero.test.ts`,
// and again under TZ=America/Los_Angeles.
//
// Fixtures are UTC instants; the window runs on Mauritius time (UTC+4).
import {
  FESTIVE_HERO,
  festiveCollectionHref,
  heroLook,
  isFestiveCollectionTag,
  isFestiveHeroOn,
  pickHeroTiles,
  shopTagHeading,
} from "./festive-hero"

const before = new Date("2026-11-29T19:59:59Z") // Sun 29 Nov 23:59:59 MU
const opens = new Date("2026-11-29T20:00:00Z")  // Mon 30 Nov 00:00 MU
const last = new Date("2026-12-25T19:59:59Z")   // Fri 25 Dec 23:59:59 MU
const after = new Date("2026-12-25T20:00:00Z")  // Sat 26 Dec 00:00 MU

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

check("window", [before, opens, last, after].map(isFestiveHeroOn), [false, true, true, false])
check("window takes ms too", isFestiveHeroOn(last.getTime()), true)
check("title", FESTIVE_HERO.collectionTitle, "The Festive Collection")
check("sale wins", heroLook(opens, true), "sale")
check("festive", heroLook(opens, false), "festive")
check("default before", heroLook(before, false), "default")
check("default after", heroLook(after, false), "default")
check("href", festiveCollectionHref("collection30"), "/shop?tag=collection30")
check("href encodes", festiveCollectionHref("new in"), "/shop?tag=new%20in")
check("href trims", festiveCollectionHref(" collection30 "), "/shop?tag=collection30")
check("href fallback", [null, undefined, "", "  "].map(festiveCollectionHref), Array(4).fill("/shop?sort=new"))
// The /shop h1 always appends an italic "collection" (capitalized), so the
// title part is "The Festive" and the page reads "The Festive Collection".
check("heading festive", shopTagHeading("collection30", "collection30", opens), "The Festive")
check("heading case/space", shopTagHeading("Collection30 ", "collection30", opens), "The Festive")
check("heading other tag", shopTagHeading("pastel", "collection30", opens), "pastel")
check("heading after window", shopTagHeading("collection30", "collection30", after), "New")
check("heading no latest", shopTagHeading("collection30", null, opens), "collection30")
check("heading latest after window, case/space", shopTagHeading("Collection30 ", "collection30", after), "New")
check("festive tag", isFestiveCollectionTag("collection30", "collection30", opens), true)
check("festive tag case/space", isFestiveCollectionTag(" Collection30", "collection30", last), true)
check("festive tag other", isFestiveCollectionTag("pastel", "collection30", opens), false)
check("festive tag no latest", isFestiveCollectionTag("collection30", null, opens), false)
check("festive tag after window", isFestiveCollectionTag("collection30", "collection30", after), false)
check("tiles dresses", pickHeroTiles([1, 2, 3], [9, 9, 9, 9, 9]), [1, 2, 3])
check("tiles fallback", pickHeroTiles([1, 2], [7, 8, 9]), [7, 8, 9])
check("tiles custom min", pickHeroTiles([1, 2], [7, 8, 9], 2), [1, 2])

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

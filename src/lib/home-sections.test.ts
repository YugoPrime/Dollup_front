// Covers home-sections.ts: which advent door gets a product row on the
// homepage and its words, the stale-page check, de-duplication between
// sections, the "latest pieces" tabs, the reassurance strip and the gift
// box countdown's spoken words. Plain script:
// `npx tsx src/lib/home-sections.test.ts`, and again under
// TZ=America/Los_Angeles.
//
// Fixtures are UTC instants; the rules run on Mauritius time (UTC+4).
import { doorOfDay } from "./advent"
import {
  countdownWords,
  doorShelfCopy,
  doorShelfHandles,
  festiveTabLabel,
  hasPhoto,
  latestTabSpecs,
  pickShelfProducts,
  reassuranceItems,
  shelfVisible,
  withoutIds,
} from "./home-sections"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const D = Date.parse
const d6 = doorOfDay(6), d7 = doorOfDay(7), d20 = doorOfDay(20)
const p = (id: string, photo = true) => ({ id, thumbnail: photo ? `https://x/${id}.jpg` : null, images: [] })
const ex = d20.excludeProductIds![0]

check("row: beachwear door", doorShelfHandles(d6), ["beachwear", "bikini-sets", "cover-ups", "one-pieces"])
check("row: none on perk doors", [2, 7, 8, 11, 12].map((d) => doorShelfHandles(doorOfDay(d))), [null, null, null, null, null])
check("row: none without a door", doorShelfHandles(null), null)
check("copy: door 6", doorShelfCopy(d6), { eyebrow: "Door 6 · today only", lead: "Rs 100 off", accent: "all beachwear", detail: d6.detail, note: "The prices below already include it.", cta: "Shop the whole offer" })
check("copy: no ' off '", [doorShelfCopy(d7).lead, doorShelfCopy(d7).accent, doorShelfCopy(d7).note, doorShelfCopy(d7).cta], ["Double points", "", null, "Shop now"])
check("pick: excluded + no photo out", pickShelfProducts([p("a"), p(ex), p("b", false), p("c")], d20).map((x) => x.id), ["a", "c"])
check("pick: 10 at most", pickShelfProducts(Array.from({ length: 14 }, (_, i) => p(`p${i}`)), d6).length, 10)
check("pick: empty", pickShelfProducts([], d6), [])
check("photo from images", hasPhoto({ id: "x", thumbnail: null, images: [{ url: "https://x/1.jpg" }] }), true)
check("stale: 6 Dec 23:59 MU", shelfVisible(6, D("2026-12-06T19:59:00Z")), true)
check("stale: 7 Dec 00:01 MU", shelfVisible(6, D("2026-12-06T20:01:00Z")), false)
check("stale: 25 Dec", shelfVisible(24, D("2026-12-24T20:01:00Z")), false)
check("dedupe", withoutIds([p("a"), p("b"), p("c")], new Set(["b"])).map((x) => x.id), ["a", "c"])
check("tabs with a tag", latestTabSpecs({ id: "ptag_1", value: "collection30" }).map((t) => [t.id, t.label, t.href, t.viewAll]), [
  ["festive", "Festive", "/shop?tag=collection30", "View the collection"],
  ["dresses", "Dresses", "/shop?category=dresses&sort=new", "View all dresses"],
  ["beachwear", "Beachwear", "/shop?category=beachwear&sort=new", "View all beachwear"],
  ["new", "All new", "/shop?sort=new", "View all new"],
])
check("festive tab filters by tag id", latestTabSpecs({ id: "ptag_1", value: "collection30" })[0].tagId, "ptag_1")
check("tabs without a tag", latestTabSpecs(null).map((t) => t.id), ["dresses", "beachwear", "new"])
check("festive label 25 Dec 23:59 MU", festiveTabLabel(D("2026-12-25T19:59:00Z")), "Festive")
check("festive label 26 Dec 00:00 MU", festiveTabLabel(D("2026-12-25T20:00:00Z")), "New collection")
check("strip", reassuranceItems(1500), [
  { href: "/shipping", title: "Island-wide delivery", line: "Free from Rs 1,500" },
  { href: "/faq", title: "Pay on delivery", line: "Cash or Juice" },
  { href: "https://api.whatsapp.com/send?phone=23059416359", title: "Need a size?", line: "WhatsApp us" },
])
check("strip without threshold", [null, undefined, 0].map((v) => reassuranceItems(v)[0].line), [null, null, null])
check("countdown words", countdownWords(13, 59), "13 hours and 59 minutes")
check("countdown words: one of each", countdownWords(1, 1), "1 hour and 1 minute")
check("countdown words: no hours", countdownWords(0, 5), "5 minutes")
check("countdown words: whole hours", countdownWords(2, 0), "2 hours")
check("countdown words: last minute", countdownWords(0, 0), "less than a minute")

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)

// Covers the /shop help-bubble rules (shop-tips.ts).
// Plain script, run with `npx tsx src/lib/shop-tips.test.ts`.
import {
  INITIAL_SHOP_TIPS_STATE,
  SHOP_TIPS_MAX_VISITS,
  anchorInView,
  applyTipAction,
  firstTipToShow,
  learnFromUrl,
  markOpened,
  parseShopTipsState,
  pickExampleCode,
  placeBubble,
  productCode,
  searchHints,
  serializeShopTipsState,
  tipAfter,
} from "./shop-tips"

let ok = true
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) {
    ok = false
    console.error(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`)
  }
}

const fresh = INITIAL_SHOP_TIPS_STATE
const page = { sessionAlreadyShown: false, hasQuery: false }

// Stored state: anything unreadable starts over, never throws.
check("no storage = fresh", parseShopTipsState(null), fresh)
check("bad json = fresh", parseShopTipsState("{oops"), fresh)
check("array = fresh", parseShopTipsState("[1,2]"), fresh)
check(
  "partial state",
  parseShopTipsState('{"visits":1,"searchKnown":true}'),
  { visits: 1, searchKnown: true, filtersKnown: false, dismissed: false },
)
check("negative visits", parseShopTipsState('{"visits":-3}').visits, 0)
check("text visits", parseShopTipsState('{"visits":"2"}').visits, 0)
check("only true counts", parseShopTipsState('{"dismissed":"yes"}').dismissed, false)
check(
  "round trip",
  parseShopTipsState(serializeShopTipsState({ visits: 2, searchKnown: true, filtersKnown: true, dismissed: true })),
  { visits: 2, searchKnown: true, filtersKnown: true, dismissed: true },
)

// Which tip opens by itself.
check("first visit: code tip", firstTipToShow(fresh, page), 1)
check("search known: filters tip", firstTipToShow({ ...fresh, searchKnown: true }, page), 2)
check("both known: nothing", firstTipToShow({ ...fresh, searchKnown: true, filtersKnown: true }, page), null)
check("filters known only: code tip", firstTipToShow({ ...fresh, filtersKnown: true }, page), 1)
check("closed with X: nothing", firstTipToShow({ ...fresh, dismissed: true }, page), null)
check("second visit still shows", firstTipToShow({ ...fresh, visits: 1 }, page), 1)
check("after 2 visits: nothing", firstTipToShow({ ...fresh, visits: SHOP_TIPS_MAX_VISITS }, page), null)
check("max visits is 2", SHOP_TIPS_MAX_VISITS, 2)
check("once per visit", firstTipToShow(fresh, { ...page, sessionAlreadyShown: true }), null)
check("search results page: nothing", firstTipToShow(fresh, { ...page, hasQuery: true }), null)

// What the URL shows she already knows.
check("searched", learnFromUrl(fresh, { hasQuery: true, hasSizeOrColor: false }).searchKnown, true)
check("filtered", learnFromUrl(fresh, { hasQuery: false, hasSizeOrColor: true }).filtersKnown, true)
check(
  "learning never forgets",
  learnFromUrl({ ...fresh, searchKnown: true }, { hasQuery: false, hasSizeOrColor: false }).searchKnown,
  true,
)

// Buttons.
check("next tip = code tip read", applyTipAction(fresh, "search-known").searchKnown, true)
check("got it = filters tip read", applyTipAction(fresh, "filters-known").filtersKnown, true)
check("X = never again", applyTipAction(fresh, "dismiss").dismissed, true)
check("opening counts a visit", markOpened({ ...fresh, visits: 1 }).visits, 2)
check("tip 2 follows tip 1", tipAfter(fresh, 1), 2)
check("no tip 2 when filters known", tipAfter({ ...fresh, filtersKnown: true }, 1), null)
check("nothing after tip 2", tipAfter(fresh, 2), null)

// Product codes.
check("handle to code", productCode("is2573"), "IS2573")
check("upper handle", productCode("IS2573"), "IS2573")
check("three digits", productCode("is999"), "IS999")
check("too short", productCode("is25"), null)
check("other handle", productCode("pearl-bow-lingerie-set"), null)
check("suffix handle", productCode("is2573-red"), null)
check("empty", productCode(null), null)
check("first code wins", pickExampleCode(["pearl-set", null, "is2560", "is2561"]), "IS2560")
check("no code", pickExampleCode(["pearl-set", undefined]), null)

// Header search hints: the code example is a real piece, or left out.
check("hints with code", searchHints("IS2573"), ["Red dress", "Dress in size S", "IS2573", "Bikini set", "Lingerie"])
check("hints without code", searchHints(null), ["Red dress", "Dress in size S", "Bikini set", "Lingerie"])
check("old dead code gone", searchHints("IS2573").includes("IS2123"), false)

// Bubble placement (phone 390x844, desktop 1440x900).
const phone = { width: 390, height: 844 }
const searchIcon = { top: 44, left: 274, width: 44, height: 44 }
const below = placeBubble(searchIcon, { width: 300, height: 160 }, phone, "below")
check("below: under the icon", below.top, 102)
check("below: kept 16px inside the right edge", below.left, 74)
check("below: tail under the icon centre", below.tail, 222)

const filtersBtn = { top: 726, left: 16, width: 176, height: 44 }
const above = placeBubble(filtersBtn, { width: 300, height: 150 }, phone, "above")
check("above: over the button", above.top, 562)
check("above: kept 16px inside the left edge", above.left, 16)
check("above: tail over the button centre", above.tail, 88)

const tinyLeft = placeBubble({ top: 10, left: 0, width: 10, height: 10 }, { width: 300, height: 100 }, phone, "below")
check("tail never leaves the corner radius", tinyLeft.tail, 24)

const desktop = { width: 1440, height: 900 }
const sizeGroup = { top: 712, left: 113, width: 258, height: 170 }
const right = placeBubble(sizeGroup, { width: 320, height: 150 }, desktop, "right")
check("right: beside the group", right.left, 389)
check("right: lined up with the group top", right.top, 712)
check("right: tail at the Size heading", right.tail, 24)
const lowGroup = { top: 800, left: 113, width: 258, height: 170 }
const rightLow = placeBubble(lowGroup, { width: 320, height: 150 }, desktop, "right")
check("right: kept 16px above the bottom", rightLow.top, 734)
check("right: tail still at the heading", rightLow.tail, 86)

// Hide while the anchor is off screen (header slid away, sticky bar hidden).
check("in view", anchorInView(searchIcon, phone), true)
check("scrolled above", anchorInView({ top: -80, left: 0, width: 44, height: 44 }, phone), false)
check("below the screen", anchorInView({ top: 900, left: 0, width: 44, height: 44 }, phone), false)
check("no size", anchorInView({ top: 10, left: 0, width: 0, height: 0 }, phone), false)
check("header half slid away", anchorInView({ top: -20, left: 0, width: 44, height: 44 }, phone), false)
// (The Filters bar hidden past the grid stays partly on screen, under the tab
// bar: ShopTips catches that with a hit test, not with this rect check.)
check("cut off at the bottom", anchorInView({ top: 830, left: 0, width: 176, height: 44 }, phone), false)
// Desktop sidebar: its list scrolls inside a box that starts under the title.
const sidebar = { top: 280, bottom: 900 }
check("group inside the sidebar box", anchorInView({ ...sizeGroup, top: 300 }, desktop, sidebar), true)
check("group scrolled above the box", anchorInView({ ...sizeGroup, top: 250 }, desktop, sidebar), false)
check("group below the box", anchorInView({ ...sizeGroup, top: 890 }, desktop, { top: 280, bottom: 880 }), false)

if (!ok) process.exit(1)
console.log("ALL PASS")

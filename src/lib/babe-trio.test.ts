// The Babe Trio (Rabbit Bra + Lace-Up Adhesive Bra + Boob Tape for Rs 1,000). Plain script:
//   node --import ./scripts/ts-resolve.mjs src/lib/babe-trio.test.ts
import {
  BRA_SIZES,
  SHADES,
  TRIO_OFF,
  TRIO_PRODUCT_IDS,
  TRIO_SLOTS,
  defaultShade,
  glueAddOn,
  pickVariants,
  pieceTitle,
  sectionData,
  shadeOptions,
  sizeOptions,
  toTrioProduct,
  trioAsk,
  trioMoves,
  trioOffer,
  trioSavings,
} from "./babe-trio"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// ---- products in the live shop's shape (store API, 31 Dec 2026) ----
type Opts = Record<string, string>
const variant = (id: string, opts: Opts, price: number, stock: number, manage = true) => ({
  id,
  manage_inventory: manage,
  inventory_quantity: stock,
  calculated_price: { calculated_amount: price, original_amount: price, currency_code: "mur" },
  options: Object.entries(opts).map(([title, value]) => ({ value, option: { title } })),
})
const CDN = "https://cdn.dollupboutique.com"
type Stock = Record<string, number>
const stockOf = (stock: Stock, id: string, fallback: number) => stock[id] ?? fallback

function shop(stock: Stock = {}, gluePrice = 650) {
  const s = (id: string, n = 40) => stockOf(stock, id, n)
  return [
    {
      handle: "is520", title: "Rabbit Bra", thumbnail: `${CDN}/products/is520/is520-freesize-nude-front.jpg`,
      images: [{ url: `${CDN}/products/is520/is520-freesize-nude-front.jpg` }, { url: `${CDN}/products/is520/is520-freesize-black-front.jpg` }],
      variants: [
        variant("r-n", { Size: "Free Size", Color: "Nude" }, 375, s("r-n")),
        variant("r-b", { Size: "Free Size", Color: "Black" }, 375, s("r-b")),
      ],
    },
    {
      handle: "is2499", title: "Adhesive Breast Lift Pads", thumbnail: `${CDN}/IS2499-black-01M87JVS.jpg`,
      images: [{ url: `${CDN}/IS2499-black-01M87JVS.jpg` }, { url: `${CDN}/IS2499-nude-01M87JVT.jpg` }],
      variants: [
        variant("p-n-sm", { Color: "Nude", Size: "S/M" }, 375, s("p-n-sm")),
        variant("p-n-lxl", { Color: "Nude", Size: "L/XL" }, 375, s("p-n-lxl")),
        variant("p-b-sm", { Color: "Black", Size: "S/M" }, 375, s("p-b-sm")),
        variant("p-b-lxl", { Color: "Black", Size: "L/XL" }, 375, s("p-b-lxl")),
      ],
    },
    {
      handle: "is2500", title: "Lace-Up Adhesive Bra", thumbnail: `${CDN}/IS2500-black-01M87JW9.jpg`,
      images: [{ url: `${CDN}/IS2500-black-01M87JW9.jpg` }, { url: `${CDN}/IS2500-nude-01M87JWA.jpg` }],
      variants: [
        variant("b-n-sm", { Color: "Nude", Size: "S/M" }, 450, s("b-n-sm")),
        variant("b-n-lxl", { Color: "Nude", Size: "L/XL" }, 450, s("b-n-lxl")),
        variant("b-b-sm", { Color: "Black", Size: "S/M" }, 450, s("b-b-sm")),
        variant("b-b-lxl", { Color: "Black", Size: "L/XL" }, 450, s("b-b-lxl")),
      ],
    },
    {
      handle: "is1361", title: "Boob Tape", thumbnail: `${CDN}/products/is1361/is1361-nude-main.jpg`,
      images: [{ url: `${CDN}/products/is1361/is1361-nude-main.jpg` }, { url: `${CDN}/products/is1361/is1361-black-main.jpg` }],
      variants: [variant("t-n", { Color: "Nude" }, 550, s("t-n")), variant("t-b", { Color: "Black" }, 550, s("t-b"))],
    },
    {
      handle: "is2382", title: "Body Glue Roll-On, 50 ml", thumbnail: `${CDN}/products/is2382/is2382-front.jpg`,
      images: [{ url: `${CDN}/products/is2382/is2382-front.jpg` }],
      variants: [variant("g", { Default: "Default" }, gluePrice, s("g"))],
    },
  ]
}
const data = (stock: Stock = {}, gluePrice = 650) => sectionData(shop(stock, gluePrice))
const offerOf = (stock: Stock = {}) => data(stock).offer!

// ---- what the offer is ----
check("three slots, in the video's order", TRIO_SLOTS.map((s) => [s.key, s.ask, s.off, s.code]), [
  ["rabbit", "Backless?", 100, "BABE-TRIO-RABBIT"],
  ["bra", "Strapless?", 125, "BABE-TRIO-BRA"],
  ["tape", "Plunging?", 150, "BABE-TRIO-TAPE"],
])
check("Rs 375 off in all", TRIO_OFF, 375)
check("five products count", [TRIO_PRODUCT_IDS.length, new Set(TRIO_PRODUCT_IDS).size], [5, 5])
check("choices", [SHADES, BRA_SIZES], [["Nude", "Black"], ["S/M", "L/XL"]])

// ---- reading a product ----
const bra = toTrioProduct(shop()[2])
check("title, handle, price", [bra.handle, bra.title, bra.price], ["is2500", "Lace-Up Adhesive Bra", 450])
check("variants: shade, size, price, stock", bra.variants[1], { id: "b-n-lxl", shade: "Nude", size: "L/XL", price: 450, inStock: true })
check("photo per shade, by file name", bra.photos, { Nude: `${CDN}/IS2500-nude-01M87JWA.jpg`, Black: `${CDN}/IS2500-black-01M87JW9.jpg` })
check("crop per shade", bra.pos, { Nude: "50% 88%", Black: "50% 72%" })
check("no photo of a shade: the thumbnail", toTrioProduct({ ...shop()[3], images: [] }).photos, {
  Nude: `${CDN}/products/is1361/is1361-nude-main.jpg`,
  Black: `${CDN}/products/is1361/is1361-nude-main.jpg`,
})
check("the glue keeps its section photo", toTrioProduct(shop()[4]).photos.Nude, `${CDN}/homepage/babe-essentials/is2382.jpg`)
check("the glue has no shade", toTrioProduct(shop()[4]).variants[0], { id: "g", shade: null, size: null, price: 650, inStock: true })
// Review focus: an option titled "Colour", values in another case.
const odd = toTrioProduct({ handle: "is1361", title: "Boob Tape", variants: [variant("x", { colour: "BLACK" }, 550, 3), variant("y", { Shade: "nude" }, 550, 0)] })
check("Colour / BLACK / Shade / nude are read", odd.variants.map((v) => [v.shade, v.inStock]), [["Black", true], ["Nude", false]])
check("untracked stock counts as in stock", toTrioProduct({ handle: "is1361", variants: [variant("x", { Color: "Nude" }, 550, 0, false)] }).variants[0].inStock, true)
check("empty product", toTrioProduct({}), { handle: "", title: "", price: 0, photos: { Nude: "", Black: "" }, pos: { Nude: "50% 50%", Black: "50% 50%" }, variants: [] })

// ---- the section's data ----
const full = data()
check("four rows, three in the trio", full.rows.map((r) => [r.ask, r.product.handle, r.inTrio]), [
  ["Backless?", "is520", true], ["Strapless?", "is2500", true], ["Plunging?", "is1361", true], ["Slipping?", "is2382", false],
])
check("Rs 1,375 → Rs 1,000", [full.offer?.full, full.offer?.price, full.offer?.save], [1375, 1000, 375])
check("slots hold their products", full.offer?.slots.map((s) => [s.key, s.products.map((p) => p.handle)]), [
  ["rabbit", ["is520", "is2499"]], ["bra", ["is2500"]], ["tape", ["is1361"]],
])
check("the glue comes with it", full.glue?.handle, "is2382")

// A slot with nothing to sell: no card, the rows stay, no "In the trio" tag.
const noTape = data({ "t-n": 0, "t-b": 0 })
check("tape sold out: no offer", noTape.offer, null)
check("tape sold out: rows stay, untagged", noTape.rows.map((r) => [r.ask, r.inTrio]), [["Backless?", false], ["Strapless?", false], ["Slipping?", false]])
// Review focus: a product missing from the shop's answer.
const noBra = sectionData(shop().filter((p) => p.handle !== "is2500"))
check("bra failed to load: no offer, rows stay", [noBra.offer, noBra.rows.map((r) => r.ask)], [null, ["Backless?", "Plunging?", "Slipping?"]])
check("nothing at all", sectionData([]), { rows: [], offer: null, glue: null })
check("the offer from trimmed products, in any order", trioOffer(shop().map(toTrioProduct).reverse())?.slots.map((s) => s.products.map((p) => p.handle)), [
  ["is520", "is2499"], ["is2500"], ["is1361"],
])
check("no products: no offer", trioOffer([]), null)
check("rabbit bra sold out: the row and the price come from the same shape", [
  data({ "r-n": 0, "r-b": 0 }).rows[0].product.handle, data({ "r-n": 0, "r-b": 0 }).offer?.full,
], ["is2499", 1375])

// ---- what she can pick ----
const all = offerOf()
check("both shades, both sizes", [shadeOptions(all), sizeOptions(all, "Nude")], [
  [{ shade: "Nude", available: true }, { shade: "Black", available: true }],
  [{ size: "S/M", available: true }, { size: "L/XL", available: true }],
])
check("starts on Nude", defaultShade(all), "Nude")
check("Nude S/M", pickVariants(all, "Nude", "S/M"), ["r-n", "b-n-sm", "t-n"])
check("Black L/XL", pickVariants(all, "Black", "L/XL"), ["r-b", "b-b-lxl", "t-b"])

// Rabbit Bra sold out in the shade: the same shape steps in, in her bra size.
const rabbitOut = offerOf({ "r-n": 0 })
check("is520 Nude sold out → is2499 Nude S/M", pickVariants(rabbitOut, "Nude", "S/M"), ["p-n-sm", "b-n-sm", "t-n"])
check("is520 Black still the Rabbit Bra", pickVariants(rabbitOut, "Black", "S/M"), ["r-b", "b-b-sm", "t-b"])

// Review focus: a shade sold out in a whole slot can't be picked, and the card starts on the other one.
const noNudeRabbit = offerOf({ "r-n": 0, "p-n-sm": 0, "p-n-lxl": 0 })
check("Nude can't be picked", shadeOptions(noNudeRabbit), [{ shade: "Nude", available: false }, { shade: "Black", available: true }])
check("starts on Black", defaultShade(noNudeRabbit), "Black")
check("nothing to add in Nude", pickVariants(noNudeRabbit, "Nude", "S/M"), null)

// A size sold out in a shade.
const noBlackLxl = offerOf({ "b-b-lxl": 0 })
check("Black L/XL can't be picked", sizeOptions(noBlackLxl, "Black"), [{ size: "S/M", available: true }, { size: "L/XL", available: false }])
check("Nude L/XL still can", sizeOptions(noBlackLxl, "Nude")[1], { size: "L/XL", available: true })
check("no variants for it", pickVariants(noBlackLxl, "Black", "L/XL"), null)
check("Black stays pickable (S/M is left)", shadeOptions(noBlackLxl)[1], { shade: "Black", available: true })
// The pads are needed in her size when the Rabbit Bra is out.
check("is520 Nude out + pads Nude L/XL out", sizeOptions(offerOf({ "r-n": 0, "p-n-lxl": 0 }), "Nude"), [
  { size: "S/M", available: true }, { size: "L/XL", available: false },
])

// ---- the Body Glue tick ----
check("glue at Rs 650: delivery becomes free", glueAddOn(data().glue, 1000), { variantId: "g", price: 650, freeDelivery: true })
check("glue at Rs 475: it doesn't", glueAddOn(data({}, 475).glue, 1000), { variantId: "g", price: 475, freeDelivery: false })
check("glue sold out: no tick", glueAddOn(data({ g: 0 }).glue, 1000), null)
check("no glue: no tick", [glueAddOn(null, 1000), glueAddOn(undefined, 1000)], [null, null])

// ---- sizes: never hand out a size she didn't pick ----
const resized = (rename: (size: string) => string) => {
  const products = shop()
  for (const p of products) for (const v of p.variants) for (const o of v.options) {
    if (o.option.title === "Size" && o.value !== "Free Size") o.value = rename(o.value)
  }
  return sectionData(products)
}
check("sizes in lower case are still read", pickVariants(resized((x) => x.toLowerCase()).offer!, "Nude", "L/XL"), ["r-n", "b-n-lxl", "t-n"])
check("sizes written S-M / L-XL: no size can be had, so no card", resized((x) => x.replace("/", "-")).offer, null)
const withXxl = shop({ "b-n-sm": 0 })
withXxl[2].variants.push(variant("b-n-xxl", { Color: "Nude", Size: "XXL" }, 450, 9))
const xxl = sectionData(withXxl).offer!
check("S/M sold out and an XXL exists: S/M can't be picked", sizeOptions(xxl, "Nude"), [{ size: "S/M", available: false }, { size: "L/XL", available: true }])
check("...and the XXL is never added for it", pickVariants(xxl, "Nude", "S/M"), null)
// No shade can be had in all three slots: nothing to sell, so no card.
const noCommonShade = data({ "r-n": 0, "p-n-sm": 0, "p-n-lxl": 0, "t-b": 0 })
check("Rabbit Nude out + tape Black out: no offer", noCommonShade.offer, null)
check("...and no row keeps its tag", noCommonShade.rows.some((r) => r.inTrio), false)

// ---- adding: what a press does, knowing what an earlier press left in the bag before it failed ----
const none = new Set<string>()
check("first press: add all three", trioMoves(["a", "b", "c"], none, none), { add: ["a", "b", "c"], drop: [] })
check("one went in before the failure: add the rest", trioMoves(["a", "b", "c"], new Set(["a"]), new Set(["a"])), { add: ["b", "c"], drop: [] })
check("she took it out of the bag herself: add it again", trioMoves(["a", "b", "c"], new Set(["a"]), none), { add: ["a", "b", "c"], drop: [] })
check("she changed size after the failure: same rabbit, the other bra", trioMoves(["a", "b2", "c"], new Set(["a"]), new Set(["a"])), { add: ["b2", "c"], drop: [] })
check("she changed shade: the pieces of the old shade come out", trioMoves(["x", "y", "z"], new Set(["a", "b"]), new Set(["a", "b", "hers"])), { add: ["x", "y", "z"], drop: ["a", "b"] })
check("she unticked the glue after it went in", trioMoves(["a", "b", "c"], new Set(["a", "g"]), new Set(["a", "g"])), { add: ["b", "c"], drop: ["g"] })
check("what she put in the bag herself is never taken out", trioMoves(["a", "b", "c"], none, new Set(["q", "a"])), { add: ["a", "b", "c"], drop: [] })

// ---- naming the piece that could not be added ----
check(
  "a piece by its variant",
  [pieceTitle(all, full.glue, "t-b"), pieceTitle(all, full.glue, "p-n-sm"), pieceTitle(all, full.glue, "g"), pieceTitle(all, full.glue, "nope")],
  ["Boob Tape", "Adhesive Breast Lift Pads", "Body Glue Roll-On", null],
)

// ---- the bag ----
const cart = {
  items: [
    { adjustments: [{ code: "BABE-TRIO-RABBIT", amount: 100 }] },
    { adjustments: [{ code: "BABE-TRIO-BRA-TEST", amount: 125 }, { code: null, amount: 5 }] },
    { adjustments: [{ code: "WEBSITE-SUNDAY", amount: 98 }] },
    { adjustments: null },
  ],
}
check("trio savings: its own codes only, test copies included", trioSavings(cart), 225)
check("no bag", [trioSavings(null), trioSavings(undefined), trioSavings({ items: null })], [0, 0, 0])
// The trio price counts once per order: with a trio in the bag, the card asks the listed price for another one.
check("no trio in the bag: Rs 1,000", trioAsk(all, null), { price: 1000, again: false })
check("a trio already in the bag: another one is Rs 1,375", trioAsk(all, cart), { price: 1375, again: true })

if (ok) console.log("ALL PASS")
else process.exit(1)

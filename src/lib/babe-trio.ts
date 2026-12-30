// The Babe Trio: Rabbit Bra + Lace-Up Adhesive Bra + Boob Tape for Rs 1,000 (Rs 375 off), sold from a card under
// the homepage "Babe essentials" list (spec docs/superpowers/specs/2026-12-31-babe-trio-design.md).
// The price itself is three automatic promotions in Medusa, one per slot (scripts/babe-trio-promotion.ts); this
// file only decides what the site shows, what she can pick and which variants go in the bag.
// Client-safe and pure.
import { HOME_DELIVERY_FREE_THRESHOLD_MUR } from "./checkout"
import { essentialsRows } from "./essentials-video"
import { getDisplayPrice } from "./format"
import { GLUE_HANDLE, GLUE_HERO_IMAGE } from "./glue-page"

export type Shade = "Nude" | "Black"
export type BraSize = "S/M" | "L/XL"
export const SHADES: readonly Shade[] = ["Nude", "Black"]
export const BRA_SIZES: readonly BraSize[] = ["S/M", "L/XL"]

/**
 * One slot per piece, in the video's order. `handles` are the products the card can add (the first one with the
 * shade in stock); `productIds` are every product that counts for the price in Medusa (IS522 is the butterfly bra's
 * old code, still in the shop). `off` is what that slot's promotion takes off: whole rupees on every bag line.
 * The backend lists the same five ids in WEBSITE_SUNDAY_EXCLUDED_PRODUCT_IDS (no Sunday 10% on them).
 */
export const TRIO_SLOTS = [
  {
    key: "rabbit",
    ask: "Backless?",
    handles: ["is520", "is2499"],
    productIds: ["prod_01KQPNEG4HP2VQ6AGSTZ10ZBKM", "prod_01M87DYN36ZYYK9A0TZQFSARNM"],
    off: 100,
    code: "BABE-TRIO-RABBIT",
  },
  {
    key: "bra",
    ask: "Strapless?",
    handles: ["is2500"],
    productIds: ["prod_01M87DYN9B475NAZ5SBB35NPT9", "prod_01KQPNEH5137C34ZT819XTW7WD"],
    off: 125,
    code: "BABE-TRIO-BRA",
  },
  {
    key: "tape",
    ask: "Plunging?",
    handles: ["is1361"],
    productIds: ["prod_01KQPN0YQFEWSA0WXYAQX0N4YF"],
    off: 150,
    code: "BABE-TRIO-TAPE",
  },
] as const

export const TRIO_OFF: number = TRIO_SLOTS.reduce((sum, s) => sum + s.off, 0)
export const TRIO_PRODUCT_IDS: string[] = TRIO_SLOTS.flatMap((s) => [...s.productIds])
/** Every trio promotion's code starts with this, tester copies included. */
export const TRIO_CODE_PREFIX = "BABE-TRIO"

export type TrioVariant = { id: string; shade: Shade | null; size: string | null; price: number; inStock: boolean }
export type TrioProduct = {
  handle: string
  title: string
  price: number
  photos: Record<Shade, string>
  /** Which part of a tall photo a square shows. */
  pos: Record<Shade, string>
  variants: TrioVariant[]
}
export type SectionRow = { ask: string; inTrio: boolean; product: TrioProduct }
export type TrioOffer = { slots: { key: string; products: TrioProduct[] }[]; full: number; price: number; save: number }

type Price = { calculated_amount?: number | null; original_amount?: number | null; currency_code?: string | null }
type SourceVariant = {
  id: string
  manage_inventory?: boolean | null
  inventory_quantity?: number | null
  calculated_price?: Price | null
  options?: { value?: string | null; option?: { title?: string | null } | null }[] | null
}
/** The StoreProduct fields this file reads. */
export type SourceProduct = {
  handle?: string | null
  title?: string | null
  thumbnail?: string | null
  images?: { url: string }[] | null
  variants?: SourceVariant[] | null
}

const SHADE_TITLES = ["color", "colour", "shade"]
const CENTRE = "50% 50%"
const POS: Record<string, Record<Shade, string>> = {
  is2500: { Nude: "50% 88%", Black: "50% 72%" },
  [GLUE_HANDLE]: { Nude: "50% 40%", Black: "50% 40%" },
}

function optionValue(v: SourceVariant, titles: string[]): string | null {
  const hit = (v.options ?? []).find((o) => titles.includes((o.option?.title ?? "").trim().toLowerCase()))
  return hit?.value?.trim() || null
}

function asShade(value: string | null): Shade | null {
  const wanted = value?.toLowerCase()
  return SHADES.find((s) => s.toLowerCase() === wanted) ?? null
}

/** A product trimmed to what the section needs, so the browser gets a few fields and not the whole record. */
export function toTrioProduct(p: SourceProduct): TrioProduct {
  const handle = (p.handle ?? "").toLowerCase()
  const urls = (p.images ?? []).map((i) => i.url)
  const fallback = p.thumbnail ?? urls[0] ?? ""
  const photo = (shade: Shade): string => {
    if (handle === GLUE_HANDLE) return GLUE_HERO_IMAGE
    const tag = `-${shade.toLowerCase()}`
    return urls.find((u) => (u.split("/").pop() ?? "").toLowerCase().includes(tag)) ?? fallback
  }
  const variants = p.variants ?? []
  return {
    handle,
    title: p.title ?? "",
    price: getDisplayPrice({ variants }).amount ?? 0,
    photos: { Nude: photo("Nude"), Black: photo("Black") },
    pos: POS[handle] ?? { Nude: CENTRE, Black: CENTRE },
    variants: variants.map((v) => ({
      id: v.id,
      shade: asShade(optionValue(v, SHADE_TITLES)),
      size: optionValue(v, ["size"]),
      price: v.calculated_price?.calculated_amount ?? 0,
      inStock: !v.manage_inventory || (v.inventory_quantity ?? 0) > 0,
    })),
  }
}

const sellable = (p: TrioProduct): boolean => p.variants.some((v) => v.inStock)

/** The offer, or null when a slot has nothing to sell (the card is then not shown). */
export function trioOffer(products: TrioProduct[]): TrioOffer | null {
  const byHandle = new Map(products.map((p) => [p.handle, p]))
  const slots = TRIO_SLOTS.map((slot) => ({
    key: slot.key as string,
    products: slot.handles.flatMap((h) => byHandle.get(h) ?? []),
  }))
  const leads = slots.map((s) => s.products.find(sellable))
  if (leads.some((p) => !p)) return null
  // Live prices: if one of them moves, the card moves with it.
  const full = leads.reduce((sum, p) => sum + (p?.price ?? 0), 0)
  return { slots, full, price: full - TRIO_OFF, save: TRIO_OFF }
}

/** Everything the section shows, from the products the page loaded. */
export function sectionData(products: SourceProduct[]): { rows: SectionRow[]; offer: TrioOffer | null; glue: TrioProduct | null } {
  const trimmed = products.map(toTrioProduct)
  const offer = trioOffer(trimmed)
  const trioAsks: string[] = TRIO_SLOTS.map((s) => s.ask)
  const rows = essentialsRows(products).map(({ ask, product }) => ({
    ask,
    inTrio: offer != null && trioAsks.includes(ask),
    product: toTrioProduct(product),
  }))
  return { rows, offer, glue: trimmed.find((p) => p.handle === GLUE_HANDLE) ?? null }
}

const isBraSize = (size: string | null): boolean => BRA_SIZES.some((s) => s === size)

/**
 * The three variants to add (rabbit, bra, tape), or null when one can't be had. In each slot the first product with
 * the shade in stock wins; a piece without bra sizes (the Rabbit Bra is Free Size, the tape has none) fits any size.
 */
export function pickVariants(offer: TrioOffer, shade: Shade, size: BraSize): string[] | null {
  const ids: string[] = []
  for (const slot of offer.slots) {
    const hit = slot.products
      .flatMap((p) => p.variants)
      .find((v) => v.inStock && v.shade === shade && (!isBraSize(v.size) || v.size === size))
    if (!hit) return null
    ids.push(hit.id)
  }
  return ids
}

export function sizeOptions(offer: TrioOffer, shade: Shade): { size: BraSize; available: boolean }[] {
  return BRA_SIZES.map((size) => ({ size, available: pickVariants(offer, shade, size) != null }))
}

export function shadeOptions(offer: TrioOffer): { shade: Shade; available: boolean }[] {
  return SHADES.map((shade) => ({ shade, available: sizeOptions(offer, shade).some((s) => s.available) }))
}

export function defaultShade(offer: TrioOffer): Shade {
  return shadeOptions(offer).find((s) => s.available)?.shade ?? SHADES[0]
}

/** The Body Glue tick: what it adds, and whether trio + glue reaches free home delivery. Null: no tick. */
export function glueAddOn(
  glue: TrioProduct | null | undefined,
  trioPrice: number,
): { variantId: string; price: number; freeDelivery: boolean } | null {
  const v = glue?.variants.find((x) => x.inStock)
  if (!v) return null
  return { variantId: v.id, price: v.price, freeDelivery: trioPrice + v.price >= HOME_DELIVERY_FREE_THRESHOLD_MUR }
}

/** After an add failed half-way: a new press adds only what is not in the bag yet. */
export function remainingAdds(plan: string[], done: ReadonlySet<string>): string[] {
  return plan.filter((id) => !done.has(id))
}

type Adj = { code?: string | null; amount?: number | null }
type CartLike = { items?: { adjustments?: Adj[] | null }[] | null } | null | undefined

/** What the trio takes off this bag (item adjustments of its own promotions). */
export function trioSavings(cart: CartLike): number {
  return (cart?.items ?? []).reduce(
    (sum, item) =>
      sum +
      (item.adjustments ?? []).reduce((s, a) => s + (a.code?.startsWith(TRIO_CODE_PREFIX) ? Number(a.amount ?? 0) : 0), 0),
    0,
  )
}

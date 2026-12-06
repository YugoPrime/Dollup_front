// Homepage B rules: which advent door gets a product row and its words, the
// stale-page check for that row, de-duplication between sections, the
// "latest pieces" tabs and the reassurance strip. Pure: no React, no Next,
// safe from server and client.
import { type Door, todaysDoor } from "./advent"
import { festiveCollectionHref, isFestiveHeroOn } from "./festive-hero"
import { formatInt } from "./loyalty-rules"

export type PhotoProduct = {
  id: string
  thumbnail?: string | null
  images?: readonly { url?: string | null }[] | null
}

export const HOME_LIMITS = { shelf: 10, tab: 8, lingerie: 6 } as const

const WHATSAPP_URL = "https://api.whatsapp.com/send?phone=23059416359"

export function hasPhoto(p: PhotoProduct): boolean {
  return Boolean(p.thumbnail) || Boolean(p.images?.some((img) => Boolean(img?.url)))
}

/** Category handles for today's door row; null on perk doors (no row) and outside the calendar. */
export function doorShelfHandles(door: Door | null): readonly string[] | null {
  if (!door || door.kind !== "category" || !door.categoryHandles?.length) return null
  return door.categoryHandles
}

export type DoorShelfCopy = { eyebrow: string; lead: string; accent: string; detail: string; note: string | null; cta: string }

/** "Rs 100 off all beachwear" → lead "Rs 100 off", accent "all beachwear". */
export function doorShelfCopy(door: Door): DoorShelfCopy {
  const at = door.label.indexOf(" off ")
  const lead = at < 0 ? door.label : door.label.slice(0, at + " off".length)
  const accent = at < 0 ? "" : door.label.slice(at + " off ".length)
  const priced = door.kind === "category"
  return {
    eyebrow: `Door ${door.day} · today only`,
    lead,
    accent,
    detail: door.detail,
    note: priced ? "The prices below already include it." : null,
    cta: priced ? "Shop the whole offer" : "Shop now",
  }
}

/** Keeps order; drops the door's excluded pieces and pieces without a photo; caps at max. */
export function pickShelfProducts<T extends PhotoProduct>(products: readonly T[], door: Door, max: number = HOME_LIMITS.shelf): T[] {
  const excluded = new Set(door.excludeProductIds ?? [])
  return products.filter((p) => !excluded.has(p.id) && hasPhoto(p)).slice(0, max)
}

/** False once the browser clock has moved past the door the server rendered the row for. */
export function shelfVisible(serverDay: number, now: number): boolean {
  return todaysDoor(now)?.day === serverDay
}

export function withoutIds<T extends { id: string }>(products: readonly T[], ids: ReadonlySet<string>): T[] {
  return products.filter((p) => !ids.has(p.id))
}

export type LatestTabSpec = {
  id: "festive" | "dresses" | "beachwear" | "new"
  label: string
  viewAll: string
  href: string
  tagId?: string
  categoryHandle?: "dresses" | "beachwear"
}

/** The tabs of "The latest pieces"; no collection tag → no festive tab. */
export function latestTabSpecs(latest: { id: string; value: string } | null): LatestTabSpec[] {
  const tabs: LatestTabSpec[] = []
  if (latest) {
    tabs.push({ id: "festive", label: "Festive", viewAll: "View the collection", href: festiveCollectionHref(latest.value), tagId: latest.id })
  }
  tabs.push(
    { id: "dresses", label: "Dresses", viewAll: "View all dresses", href: "/shop?category=dresses&sort=new", categoryHandle: "dresses" },
    { id: "beachwear", label: "Beachwear", viewAll: "View all beachwear", href: "/shop?category=beachwear&sort=new", categoryHandle: "beachwear" },
    { id: "new", label: "All new", viewAll: "View all new", href: "/shop?sort=new" },
  )
  return tabs
}

/** "Festive" while the festive hero runs; "New collection" after it. */
export function festiveTabLabel(now: number): string {
  return isFestiveHeroOn(now) ? "Festive" : "New collection"
}

/**
 * What a screen reader says after "Door N opens in" under the gift box (the
 * digits on screen are hidden from it): "13 hours and 59 minutes",
 * "1 hour and 1 minute", "5 minutes", "2 hours", "less than a minute".
 */
export function countdownWords(hours: number, minutes: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
  const parts = [hours > 0 ? unit(hours, "hour") : null, minutes > 0 ? unit(minutes, "minute") : null].filter(Boolean)
  return parts.length ? parts.join(" and ") : "less than a minute"
}

export type ReassuranceItem ={ href: string; title: string; line: string | null }

/** Delivery, payment and WhatsApp; no free-delivery line without a threshold. */
export function reassuranceItems(freeOverMur: number | null | undefined): ReassuranceItem[] {
  const line = typeof freeOverMur === "number" && freeOverMur > 0 ? `Free from Rs ${formatInt(freeOverMur)}` : null
  return [
    { href: "/shipping", title: "Island-wide delivery", line },
    { href: "/faq", title: "Pay on delivery", line: "Cash or Juice" },
    { href: WHATSAPP_URL, title: "Need a size?", line: "WhatsApp us" },
  ]
}

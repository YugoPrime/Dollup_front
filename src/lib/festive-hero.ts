// The festive homepage hero ("The Festive Collection", look B · champagne
// baubles). Pure: no React, no Next, safe from server and client.
//
// The window carries its own +04:00 offset, so the switch compares absolute
// instants and the viewer's timezone never matters. The hero switches on the
// browser clock (HeroShell), like the Black Friday hero, so a cached page
// changes look on time.

export const FESTIVE_HERO = {
  startsAt: "2026-11-30T00:00:00+04:00",
  endsAt: "2026-12-25T23:59:59+04:00",
  collectionTitle: "The Festive Collection",
  /** /shop?tag= title part: the page's h1 adds an italic "collection". */
  shopTitle: "The Festive",
} as const

const toMs = (now: number | Date): number => (typeof now === "number" ? now : now.getTime())

/** True from startsAt to endsAt, both ends included. */
export function isFestiveHeroOn(now: number | Date): boolean {
  const t = toMs(now)
  return t >= Date.parse(FESTIVE_HERO.startsAt) && t <= Date.parse(FESTIVE_HERO.endsAt)
}

/** Which hero shows. A running mono sale always wins over the festive look. */
export function heroLook(now: number | Date, saleOn: boolean): "sale" | "festive" | "default" {
  if (saleOn) return "sale"
  return isFestiveHeroOn(now) ? "festive" : "default"
}

/** "Shop the collection" target: the latest collection tag, or new-in. */
export function festiveCollectionHref(tag: string | null | undefined): string {
  const t = tag?.trim()
  return t ? `/shop?tag=${encodeURIComponent(t)}` : "/shop?sort=new"
}

const sameTag = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** True when /shop?tag=<tagValue> is the festive collection: the latest tag, inside the window. */
export function isFestiveCollectionTag(
  tagValue: string,
  latestTag: string | null | undefined,
  now: number | Date,
): boolean {
  return Boolean(latestTag) && sameTag(tagValue, latestTag as string) && isFestiveHeroOn(now)
}

/**
 * /shop?tag= title. The shop h1 renders "{title} <em>collection</em>"
 * (capitalized). The latest collection tag reads "The Festive Collection"
 * inside the window and "New Collection" after it; any other tag reads
 * "<Tag> Collection".
 */
export function shopTagHeading(
  tagValue: string,
  latestTag: string | null | undefined,
  now: number | Date,
): string {
  if (latestTag && sameTag(tagValue, latestTag)) {
    return isFestiveHeroOn(now) ? FESTIVE_HERO.shopTitle : "New"
  }
  return tagValue
}

/** Dresses lead the festive hero; too few of them → today's mixed tiles. */
export function pickHeroTiles<T>(dresses: T[], mixed: T[], min = 3): T[] {
  return dresses.length >= min ? dresses : mixed
}

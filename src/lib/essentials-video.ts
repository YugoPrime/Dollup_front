// The homepage "Babe essentials" section: a short video and the four questions it asks, each with its product.
// Client-safe: no server-only imports.
import { isBuyable, type FeaturedSource } from "./glue-page"

/**
 * On the CDN, not in public/: dollupboutique.com answers a partial download with the whole file, and iPhones refuse
 * to play video from such a server. Files there are cached for a year, so a new version needs a new folder (v2).
 * No prices in the video: the list beside it shows the live ones.
 */
export const ESSENTIALS_VIDEO = {
  src: "https://cdn.dollupboutique.com/homepage/essentials-video/v1/video.mp4",
  poster: "https://cdn.dollupboutique.com/homepage/essentials-video/v1/poster.jpg",
} as const

/** In the video's order. The first handle that is in stock gets the row (IS2499 is IS520's shape under another code). */
export const ESSENTIALS_QUESTIONS = [
  { ask: "Backless?", handles: ["is520", "is2499"] },
  { ask: "Strapless?", handles: ["is2500"] },
  { ask: "Plunging?", handles: ["is1361"] },
  { ask: "Slipping?", handles: ["is2382"] },
] as const

export const ESSENTIALS_HANDLES: string[] = ESSENTIALS_QUESTIONS.flatMap((q) => [...q.handles])

type EssentialsSource = FeaturedSource & { handle?: string | null }

/** One row per question that has a product in stock. */
export function essentialsRows<T extends EssentialsSource>(products: T[]): { ask: string; product: T }[] {
  const byHandle = new Map(products.map((p) => [p.handle?.toLowerCase(), p]))
  return ESSENTIALS_QUESTIONS.flatMap(({ ask, handles }) => {
    const product = handles.map((h) => byHandle.get(h)).find((p) => p != null && isBuyable(p))
    return product ? [{ ask, product }] : []
  })
}

/** `choice` = the last button she pressed; `calm` = reduced motion or data saver is on. */
export function shouldPlay({ visible, choice, calm }: { visible: boolean; choice: "play" | "pause" | null; calm: boolean }): boolean {
  return visible && (choice ? choice === "play" : !calm)
}

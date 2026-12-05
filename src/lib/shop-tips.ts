// /shop help bubbles (Rahvi, 5 Dec 2026): most DMs ask "price?" and "size?"
// for a piece seen on Instagram, so a shopper's first visits to /shop get two
// small tips: (1) search the code from the post, (2) filter by size and colour.
// Pure rules only; the bubble itself is components/shop/ShopTips.tsx.

export const SHOP_TIPS_STORAGE_KEY = "dub_shop_tips_v1";
export const SHOP_TIPS_SESSION_KEY = "dub_shop_tips_session_v1";
/** Visits (browser sessions) in which a tip may open by itself. */
export const SHOP_TIPS_MAX_VISITS = 2;

export type ShopTip = 1 | 2;

export type ShopTipsState = {
  /** Visits in which a tip opened by itself. */
  visits: number;
  /** Tip 1 read, or she searched on her own. */
  searchKnown: boolean;
  /** Tip 2 read, or she filtered by size or colour on her own. */
  filtersKnown: boolean;
  /** Closed with X or Esc: never again. */
  dismissed: boolean;
};

export const INITIAL_SHOP_TIPS_STATE: ShopTipsState = {
  visits: 0,
  searchKnown: false,
  filtersKnown: false,
  dismissed: false,
};

/** Stored state; anything unreadable starts over. */
export function parseShopTipsState(raw: string | null): ShopTipsState {
  if (!raw) return { ...INITIAL_SHOP_TIPS_STATE };
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { ...INITIAL_SHOP_TIPS_STATE };
    const o = v as Record<string, unknown>;
    const visits = typeof o.visits === "number" && Number.isFinite(o.visits) && o.visits > 0 ? Math.floor(o.visits) : 0;
    return {
      visits,
      searchKnown: o.searchKnown === true,
      filtersKnown: o.filtersKnown === true,
      dismissed: o.dismissed === true,
    };
  } catch {
    return { ...INITIAL_SHOP_TIPS_STATE };
  }
}

export function serializeShopTipsState(state: ShopTipsState): string {
  return JSON.stringify(state);
}

/** A search (?q=) or a size/colour filter in the URL means she already knows that part. */
export function learnFromUrl(
  state: ShopTipsState,
  url: { hasQuery: boolean; hasSizeOrColor: boolean },
): ShopTipsState {
  return {
    ...state,
    searchKnown: state.searchKnown || url.hasQuery,
    filtersKnown: state.filtersKnown || url.hasSizeOrColor,
  };
}

/** The tip that opens by itself on this page, or null. Never on a search results page. */
export function firstTipToShow(
  state: ShopTipsState,
  page: { sessionAlreadyShown: boolean; hasQuery: boolean },
): ShopTip | null {
  if (state.dismissed || page.sessionAlreadyShown || page.hasQuery) return null;
  if (state.visits >= SHOP_TIPS_MAX_VISITS) return null;
  if (!state.searchKnown) return 1;
  if (!state.filtersKnown) return 2;
  return null;
}

/** A tip opened by itself: one more visit used. */
export function markOpened(state: ShopTipsState): ShopTipsState {
  return { ...state, visits: state.visits + 1 };
}

export type ShopTipAction = "search-known" | "filters-known" | "dismiss";

export function applyTipAction(state: ShopTipsState, action: ShopTipAction): ShopTipsState {
  if (action === "search-known") return { ...state, searchKnown: true };
  if (action === "filters-known") return { ...state, filtersKnown: true };
  return { ...state, dismissed: true };
}

/** What "Next tip" leads to. */
export function tipAfter(state: ShopTipsState, tip: ShopTip): ShopTip | null {
  if (tip === 1 && !state.filtersKnown && !state.dismissed) return 2;
  return null;
}

/** "is2573" → "IS2573"; other handles have no code. */
export function productCode(handle: string | null | undefined): string | null {
  if (!handle) return null;
  const m = /^is(\d{3,5})$/i.exec(handle.trim());
  return m ? `IS${m[1]}` : null;
}

/** First product code among handles (newest first), or null. */
export function pickExampleCode(handles: Iterable<string | null | undefined>): string | null {
  for (const h of handles) {
    const code = productCode(h);
    if (code) return code;
  }
  return null;
}

/** Header search placeholder examples. The code is a real piece in stock, or left out. */
export function searchHints(exampleCode: string | null): string[] {
  return ["Red dress", "Dress in size S", ...(exampleCode ? [exampleCode] : []), "Bikini set", "Lingerie"];
}

export type Box = { top: number; left: number; width: number; height: number };
export type Placement = "below" | "above" | "right";

const GAP = 14; // between the control and a bubble under or over it
const SIDE_GAP = 18; // between a sidebar group and the bubble beside it
const MARGIN = 16; // from the screen edge
const TAIL_INSET = 24; // keep the tail clear of the bubble's rounded corners

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Where the bubble goes, in viewport px. `tail` is the tail's offset along the
 * edge that faces the control: x for below/above, y for right.
 */
export function placeBubble(
  anchor: Box,
  bubble: { width: number; height: number },
  viewport: { width: number; height: number },
  placement: Placement,
): { top: number; left: number; tail: number } {
  if (placement === "right") {
    const left = anchor.left + anchor.width + SIDE_GAP;
    const top = clamp(anchor.top, MARGIN, viewport.height - MARGIN - bubble.height);
    // Points at the group's heading row ("SIZE"), 20 px under its top.
    const tail = clamp(anchor.top + 20 - top, TAIL_INSET, bubble.height - TAIL_INSET);
    return { top, left, tail };
  }
  const centerX = anchor.left + anchor.width / 2;
  const left = clamp(centerX - bubble.width / 2, MARGIN, viewport.width - MARGIN - bubble.width);
  const top =
    placement === "below" ? anchor.top + anchor.height + GAP : anchor.top - GAP - bubble.height;
  const tail = clamp(centerX - left, TAIL_INSET, bubble.width - TAIL_INSET);
  return { top, left, tail };
}

/**
 * The control's top edge is on screen, and inside `clip` (the sidebar's own
 * scroll box) when given. The phone header slides away on scroll, the filter
 * bar hides past the grid, and the sidebar list scrolls on its own.
 */
export function anchorInView(
  anchor: Box,
  viewport: { width: number; height: number },
  clip?: { top: number; bottom: number },
): boolean {
  if (anchor.width <= 0 || anchor.height <= 0) return false;
  const top = Math.max(0, clip?.top ?? 0);
  const bottom = Math.min(viewport.height, clip?.bottom ?? viewport.height);
  const head = Math.min(anchor.height, 24); // the icon, button or group heading
  return anchor.top >= top - 4 && anchor.top + head <= bottom;
}

import { seasonalNavLink } from "./advent";
import { SALE_PATH, isSaleActive } from "./sale-campaign";
import { AFTER_DARK_PATH } from "./after-dark";
import { GIFT_VOUCHER_PATH } from "./gift-voucher";

export type NavLink = {
  label: string;
  href: string;
  badge?: "hot";
  children?: { label: string; href: string }[];
};

export const NAV_LINKS: NavLink[] = [
  { label: "New Arrivals", href: "/shop" },
  {
    label: "Outfit",
    href: "/shop?category=clothing",
    children: [
      { label: "Dresses", href: "/shop?category=dresses" },
      { label: "Two-Pieces Set", href: "/shop?category=two-piece-outfits" },
      { label: "Jumpsuits", href: "/shop?category=jumpsuits" },
      { label: "Top", href: "/shop?category=tops" },
      { label: "Bottom", href: "/shop?category=bottoms" },
      { label: "Winter", href: "/shop?category=winter" },
    ],
  },
  { label: "Lingerie", href: "/shop?category=lingerie" },
  { label: "After Dark", href: AFTER_DARK_PATH, badge: "hot" },
  { label: "Beachwear", href: "/shop?category=beachwear" },
  { label: "Accessories", href: "/shop?category=accessories" },
  { label: "Sale", href: SALE_PATH },
];

export const FOOTER_SHOP = [
  { label: "All Products", href: "/shop" },
  { label: "Dresses", href: "/shop?category=dresses" },
  { label: "Lingerie", href: "/shop?category=lingerie" },
  { label: "After Dark", href: AFTER_DARK_PATH },
  { label: "Beachwear", href: "/shop?category=beachwear" },
  { label: "Accessories", href: "/shop?category=accessories" },
  { label: "Gift Voucher", href: GIFT_VOUCHER_PATH },
  { label: "Sale", href: SALE_PATH },
];

// Swaps the "Sale" slot for the advent link while the calendar is live (or
// about to open). A running sale keeps its slot. The static constants above
// stay as the post-advent default.
function withSeasonalSlot<T extends { label: string; href: string }>(links: T[], now: number): T[] {
  if (isSaleActive(now)) return links;
  const seasonal = seasonalNavLink(now);
  if (!seasonal) return links;
  return links.map((l) => (l.href === SALE_PATH ? ({ ...l, ...seasonal } as T) : l));
}

export function navLinks(now: number): NavLink[] {
  return withSeasonalSlot(NAV_LINKS, now);
}

export function footerShopLinks(now: number): { label: string; href: string }[] {
  return withSeasonalSlot(FOOTER_SHOP, now);
}

export const FOOTER_HELP = [
  { label: "Track Order", href: "/track-order" },
  { label: "Contact Us", href: "/contact" },
  { label: "Size Guide", href: "/size-guide" },
  { label: "FAQ", href: "/faq" },
  { label: "Shipping", href: "/shipping" },
  { label: "Returns", href: "/returns" },
];

export const FOOTER_ABOUT = [
  { label: "Our Story", href: "/about" },
  { label: "Lookbook", href: "/lookbook" },
  { label: "Events & Giveaways", href: "/events" },
  { label: "Loyalty Programme", href: "/loyalty" },
  { label: "Wishlist", href: "/wishlist" },
];

export const FOOTER_LEGAL = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Cookie preferences", href: "/privacy/cookies" },
  { label: "Terms & Conditions", href: "/terms" },
  { label: "Returns Policy", href: "/returns" },
];

// Pulls the `category` query-string slug out of `/shop?category=<handle>` hrefs.
// Returns null for non-category links (e.g. `?sort=new`, `?on_sale=1`) so the
// stock-filter leaves them alone.
function categoryHandleFromHref(href: string): string | null {
  const queryStart = href.indexOf("?");
  if (queryStart === -1) return null;
  const params = new URLSearchParams(href.slice(queryStart + 1));
  return params.get("category");
}

// Category handles the header menu links to, at its leaf level (Dresses,
// Lingerie, Beachwear, ... but not the "Outfit" parent). The /sale page uses
// the same groups for its category chips.
export const NAV_CATEGORY_HANDLES: string[] = NAV_LINKS.flatMap(
  (link) => link.children?.map((c) => c.href) ?? [link.href],
)
  .map(categoryHandleFromHref)
  .filter((h): h is string => h != null);

// Drops nav entries whose target category has no in-stock products. Non-category
// links (New Arrivals, Sale) pass through. A parent stays when any of its
// children remain, even if the parent's own category is empty.
export function filterNavLinksByStockedHandles(
  links: NavLink[],
  stocked: Set<string>,
): NavLink[] {
  const out: NavLink[] = [];
  for (const link of links) {
    const ownHandle = categoryHandleFromHref(link.href);
    const ownHasStock = ownHandle == null || stocked.has(ownHandle);
    const filteredChildren = link.children
      ? link.children.filter((c) => {
          const h = categoryHandleFromHref(c.href);
          return h == null || stocked.has(h);
        })
      : undefined;
    const hasChildrenLeft = !!filteredChildren && filteredChildren.length > 0;
    if (!ownHasStock && !hasChildrenLeft) continue;
    out.push(
      filteredChildren !== undefined
        ? { ...link, children: filteredChildren }
        : link,
    );
  }
  return out;
}


import Link from "next/link";
import Image from "next/image";
import { navLinks, filterNavLinksByStockedHandles, type NavLink } from "@/lib/nav";
import { adventNowMs } from "@/lib/advent";
import { getCategoryHandlesWithStock, getSearchExampleCode } from "@/lib/products";
import { HeaderNavItem } from "@/components/header/HeaderNavItem";
import { HeaderSearchDesktop } from "@/components/header/HeaderSearch";
import { HeaderSearchMobileOverlay } from "@/components/header/HeaderSearchMobileOverlay";
import { HeaderAccountMenu } from "@/components/header/HeaderAccountMenu";
import { HeaderCartButton } from "@/components/header/HeaderCartButton";
import { HeaderMobileMenu } from "@/components/header/HeaderMobileMenu";
import { HeaderShell } from "@/components/header/HeaderShell";
import { PromoBar } from "@/components/header/PromoBar";

export async function Header() {
  // Hide menu entries for categories that are completely out of stock. Falls
  // back to the full static list if Medusa is slow or errors so the header
  // never disappears.
  const now = adventNowMs();
  const allLinks = navLinks(now);
  let visibleNav: NavLink[] = allLinks;
  const [stocked, exampleCode] = await Promise.all([
    getCategoryHandlesWithStock().catch((err) => {
      console.error("Header nav stock-filter failed; using full list:", err);
      return null;
    }),
    // The search box's code example: a real piece in stock, or no code at all.
    getSearchExampleCode().catch(() => null),
  ]);
  if (stocked) visibleNav = filterNavLinksByStockedHandles(allLinks, stocked);
  return (
    <HeaderShell className="sticky top-0 z-[100] border-b border-blush-400 bg-white">
      <PromoBar initialNow={now} />

      {/* md up to nav (768-1199px): two rows, the menu links wrap under the logo row, because the links do not
          fit beside the search box and icons there. From nav (1200px): one row. Keep the two rows under the
          desktop height (104px): product pages stick their buy panel 140px from the top. */}
      <div className="flex min-h-[72px] items-center gap-3 px-4 md:min-h-0 md:flex-wrap md:gap-x-6 md:gap-y-0 md:px-8 md:pt-1 nav:min-h-[104px] nav:flex-nowrap nav:pt-0">
        <Link href="/" aria-label="Doll Up Boutique" className="flex shrink-0 items-center">
          <Image
            src="/logo.png"
            alt="Doll Up Boutique"
            width={260}
            height={224}
            loading="eager"
            sizes="(max-width: 768px) 70px, 102px"
            className="h-[60px] w-auto md:h-[64px] nav:h-[88px]"
          />
        </Link>

        <nav className="hidden items-center justify-center gap-x-5 md:order-last md:flex md:basis-full md:pb-2.5 md:pt-1 lg:gap-x-7 nav:order-none nav:flex-1 nav:py-0">
          {visibleNav.map((link) => (
            <HeaderNavItem key={link.label} link={link} />
          ))}
        </nav>

        <HeaderSearchDesktop exampleCode={exampleCode} />

        {/* Desktop-only icon cluster — wishlist/account/cart live in the mobile bottom bar */}
        <div className="hidden items-center gap-1 md:flex">
          <Link
            href="/wishlist"
            prefetch={false}
            className="rounded-md p-2 hover:bg-blush-100"
            aria-label="Wishlist"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </Link>
          <HeaderAccountMenu />
          <HeaderCartButton />
        </div>

        {/* Mobile-only: search icon pinned right, then hamburger. The
            hamburger component renders its dropdown drawer as a sibling
            (fragment), so it must stay a direct child of this row. */}
        <div className="ml-auto flex items-center md:hidden">
          <HeaderSearchMobileOverlay exampleCode={exampleCode} />
        </div>
        <HeaderMobileMenu navLinks={visibleNav} />
      </div>
    </HeaderShell>
  );
}

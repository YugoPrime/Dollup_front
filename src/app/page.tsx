import { Suspense } from "react";
import type { Metadata } from "next";
import {
  listFeatured,
  listHeroDresses,
  listEssentials,
  listSaleProducts,
  getLatestCollectionTag,
} from "@/lib/products";
import { spotlightCopy } from "@/lib/sale-spotlight";
import {
  HeroBento,
  HeroBentoProducts,
  HeroBentoProductSkeleton,
} from "@/components/home/HeroBento";
import { AdventSection } from "@/components/home/AdventSection";
import { DoorShelf } from "@/components/home/DoorShelf";
import { LatestPieces } from "@/components/home/LatestPieces";
import { LingerieAfterDark } from "@/components/home/LingerieAfterDark";
import { ReassuranceStrip } from "@/components/home/ReassuranceStrip";
import { adventNowMs, todaysDoor } from "@/lib/advent";
import { festiveCollectionHref, isFestiveHeroOn, pickHeroTiles } from "@/lib/festive-hero";
import { CategoryIcons } from "@/components/home/CategoryIcons";
import { SalesOfTheMonth } from "@/components/home/SalesOfTheMonth";
import { EssentialsBundleBanner } from "@/components/home/EssentialsBundleBanner";
import { salesOfMonthConfig } from "@/lib/sales-of-month";
import { salePhase } from "@/lib/sale-campaign";
import { sanitizeRichText } from "@/lib/sanitize-html";
import { LoyaltyTeaser } from "@/components/home/LoyaltyTeaser";
import { MysteryBoxTeaser } from "@/components/home/MysteryBoxTeaser";
import { MysteryBoxGate } from "@/components/events/MysteryBoxGate";
import { isMysteryBoxPaused } from "@/lib/mystery-box";
import { InstagramMosaic } from "@/components/home/InstagramMosaic";
import { BabeEssentials } from "@/components/home/BabeEssentials";
import {
  CategoryIconSkeleton,
  EssentialsSkeleton,
  InstagramSkeleton,
  ProductRailSkeleton,
} from "@/components/home/HomeSkeletons";

export const revalidate = 300;

export function generateMetadata(): Metadata {
  return {
    title: "Doll Up Boutique",
    description:
      "Shop dresses, lingerie, beachwear and accessories in Mauritius, delivered island-wide with payment on delivery (cash or Juice).",
    alternates: { canonical: "/" },
    openGraph: {
      title: "Doll Up Boutique",
      description:
        "Shop dresses, lingerie, beachwear and accessories in Mauritius, delivered island-wide.",
      url: "/",
    },
  };
}

export default async function HomePage() {
  // The latest collection tag: the festive hero button and the Festive tab, or
  // new-in when there is none.
  const latest = await getLatestCollectionTag().catch(() => null);
  // One render time for every section that depends on the day; the browser
  // decides again on its own clock (useAdventNow), so a cached page is never stale.
  const now = adventNowMs();
  const shelfDay = todaysDoor(now)?.day ?? null;

  return (
    <>
      <HeroBento initialNow={now} collectionHref={festiveCollectionHref(latest?.value)}>
        <Suspense fallback={<HeroBentoProductSkeleton />}>
          <HeroProductMosaic />
        </Suspense>
      </HeroBento>
      <ReassuranceStrip />
      {shelfDay != null && <AdventSection initialNow={now} />}
      <Suspense fallback={null}>
        <DoorShelf day={shelfDay} initialNow={now} />
      </Suspense>
      <Suspense fallback={<ProductRailSkeleton />}>
        <LatestPieces latest={latest} shelfDay={shelfDay} initialNow={now} />
      </Suspense>
      <Suspense fallback={<ProductRailSkeleton />}>
        <LingerieAfterDark shelfDay={shelfDay} />
      </Suspense>
      <Suspense fallback={<CategoryIconSkeleton />}>
        <CategoryIcons />
      </Suspense>
      <SalesOfTheMonth
        descriptionHtml={sanitizeRichText(salesOfMonthConfig.description)}
        peakDescriptionHtml={sanitizeRichText(salesOfMonthConfig.peak.description)}
        initialActive={salePhase(new Date(), salesOfMonthConfig) === "active"}
        initialPeak={salePhase(new Date(), salesOfMonthConfig.peak) === "active"}
      />
      <EssentialsBundleBanner />
      <Suspense fallback={<EssentialsSkeleton />}>
        <BabeEssentialsSection />
      </Suspense>
      <MysteryBoxGate initialPaused={isMysteryBoxPaused()}>
        <MysteryBoxTeaser />
      </MysteryBoxGate>
      <LoyaltyTeaser />
      <Suspense fallback={<InstagramSkeleton />}>
        <InstagramMosaic />
      </Suspense>
    </>
  );
}

async function HeroProductMosaic() {
  // While a "mono" sale runs, the tiles are the sale's pinned picks (the ad
  // carousel cards, in /sale order, sold-out ones skipped) with their % off,
  // so the hero never shows full-price new stock under "up to 50% off".
  // Decided at render time: at the very end of the sale the ISR page may keep
  // the picks a few minutes longer; their chips vanish with the prices.
  if (spotlightCopy(adventNowMs())) {
    const picks = await listSaleProducts({ chipHandles: [], limit: 5 })
      .then((listing) => listing.products)
      .catch((err) => {
        console.error("listSaleProducts (hero) failed:", err);
        return [];
      });
    if (picks.length >= 3) return <HeroBentoProducts products={picks} saleChips />;
  }
  // Festive window (until 25 Dec): dresses lead; fewer than 3 → today's mix,
  // fetched only then.
  const dresses = isFestiveHeroOn(adventNowMs())
    ? await listHeroDresses().catch((err) => {
        console.error("listHeroDresses failed:", err);
        return [];
      })
    : [];
  const featured =
    dresses.length >= 3
      ? []
      : await listFeatured().catch((err) => {
          console.error("listFeatured failed:", err);
          return [];
        });
  return <HeroBentoProducts products={pickHeroTiles(dresses, featured)} />;
}

async function BabeEssentialsSection() {
  const essentials = await listEssentials().catch((err) => {
    console.error("listEssentials failed:", err);
    return [];
  });
  return <BabeEssentials products={essentials} />;
}

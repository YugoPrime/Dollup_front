import type { Metadata } from "next";
import { getLoyaltyRules } from "@/lib/loyalty-rules";
import { getReviewRequest } from "@/lib/review-server";
import { getStoreConfig } from "@/lib/store-config";
import { ReviewForm, ReviewMessage } from "./ReviewForm";

// Per-customer link: always rendered fresh, never indexed.
export const dynamic = "force-dynamic";

const OG_TITLE = "Doll Up Boutique — share your look";
const OG_DESCRIPTION = "Add a photo and a few words about your Doll Up order.";

// Generic on purpose: a WhatsApp preview of the link must never show what she
// bought. Explicit openGraph/twitter so nothing product-specific can leak in.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Share your look",
    description: OG_DESCRIPTION,
    robots: { index: false, follow: false, nocache: true },
    openGraph: {
      title: OG_TITLE,
      description: OG_DESCRIPTION,
      siteName: "Doll Up Boutique",
      images: [{ url: "/og-default.jpg", width: 1200, height: 630, alt: "Doll Up Boutique" }],
    },
    twitter: { card: "summary_large_image", title: OG_TITLE, description: OG_DESCRIPTION, images: ["/og-default.jpg"] },
  };
}

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [request, rules, config] = await Promise.all([
    getReviewRequest(token),
    getLoyaltyRules(),
    getStoreConfig(),
  ]);
  const contact = { instagramUrl: config.store.instagram_url, whatsappUrl: config.store.whatsapp_url };

  if (!request || request.status === "expired") return <ReviewMessage state="expired" contact={contact} />;
  if (request.status === "used") return <ReviewMessage state="used" contact={contact} />;
  return <ReviewForm token={token} request={request} minRedeem={rules.minRedeem} contact={contact} />;
}

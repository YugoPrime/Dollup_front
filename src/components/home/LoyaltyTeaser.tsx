import { Clock, Gift, Star } from "lucide-react";
import { LoyaltyTeaserStatus } from "@/components/home/LoyaltyTeaserStatus";
import { formatInt, getLoyaltyRules, type LoyaltyRules } from "@/lib/loyalty-rules";

// Numbers come from the shop's live rules (see loyalty-rules.ts).
function perks(r: LoyaltyRules) {
  return [
    { key: "earn", Icon: Star, body: `Earn **${r.earnPer100} points** per Rs 100 - redeem from **${formatInt(r.minRedeem)} pts**.` },
    { key: "welcome", Icon: Gift, body: `**${formatInt(r.welcomeBonus)} points** welcome gift when you sign up.` },
    { key: "early", Icon: Clock, body: "**Early access** to new drops." },
  ];
}

function renderPerk(body: string) {
  const parts = body.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={index} className="font-bold text-coral-500">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

export async function LoyaltyTeaser() {
  const rules = await getLoyaltyRules();
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-[#FCE9E4] to-cream py-10 md:py-14">
      <div
        className="absolute right-[-90px] top-12 h-[220px] w-[220px] rounded-full bg-coral-300/20"
        aria-hidden
      />
      <div className="relative mx-auto max-w-[1080px] px-6 md:px-10">
        <div className="grid items-center gap-10 md:grid-cols-[1fr_1.4fr]">
          <LoyaltyTeaserStatus />
          <div className="grid gap-3">
            {perks(rules).map((perk) => (
              <div
                key={perk.key}
                className="flex items-center gap-3.5 rounded-2xl bg-white p-3.5 shadow-[0_2px_6px_rgba(229,96,74,0.06)]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-coral-500 text-white">
                  <perk.Icon aria-hidden className="size-[18px]" strokeWidth={1.6} />
                </span>
                <p className="font-sans text-[12px] leading-[1.4] text-ink md:text-[13px]">
                  {renderPerk(perk.body)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

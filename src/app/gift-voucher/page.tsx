import type { Metadata } from "next";
import { formatRs, GIFT_VOUCHER_MAX_MUR, GIFT_VOUCHER_MIN_MUR } from "@/lib/gift-voucher";
import { VoucherRequestForm } from "./VoucherRequestForm";

const DESCRIPTION =
  "Give a Doll Up Boutique gift voucher in Mauritius. Choose the amount, add a message, and send it on WhatsApp. Valid 12 months.";

export const metadata: Metadata = {
  title: "Gift Voucher",
  description: DESCRIPTION,
  alternates: { canonical: "/gift-voucher" },
  openGraph: { title: "Doll Up Boutique gift voucher", description: DESCRIPTION, url: "/gift-voucher" },
};

const STEPS = [
  { title: "Write the voucher", body: "Choose the amount and add your message." },
  { title: "Pay by Juice or bank transfer", body: "You'll see our account details and your reference on the next page." },
  { title: "Send it on WhatsApp", body: "Once we see your payment, we email you the voucher to forward." },
];

const GOOD_TO_KNOW = [
  "Valid for 12 months from the day we receive your payment.",
  "It can be spent on our website, or by message on Instagram, Facebook and WhatsApp.",
  "It pays for the clothes and the delivery. Anything left over stays on the voucher for next time.",
  `From ${formatRs(GIFT_VOUCHER_MIN_MUR)} to ${formatRs(GIFT_VOUCHER_MAX_MUR)}. For a bigger amount, message us.`,
  "It can't be used on pre-orders or swapped for cash.",
];

export default function GiftVoucherPage() {
  return (
    <div className="bg-cream">
      <header className="mx-auto max-w-[1100px] px-5 pb-8 pt-10 md:px-8 md:pb-12 md:pt-16">
        <h1 className="max-w-[14ch] font-display text-[40px] font-semibold leading-[1.02] tracking-[-0.5px] text-ink md:text-[60px]">
          You give it, they <em className="font-normal text-champagne-bronze-deep">choose</em> it.
        </h1>
        <p className="mt-4 max-w-[52ch] font-sans text-[16px] leading-relaxed text-ink-soft">
          A Doll Up gift voucher with your own message, ready to send on WhatsApp. No guessing the size.
        </p>
      </header>

      <VoucherRequestForm />

      <section className="mt-14 border-t border-champagne-200 bg-cream-50 py-12 md:mt-20 md:py-16">
        <div className="mx-auto grid max-w-[1100px] gap-12 px-5 md:grid-cols-2 md:gap-16 md:px-8">
          <div>
            <h2 className="font-display text-[26px] font-semibold text-ink">How it works</h2>
            <ol className="mt-5 space-y-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-champagne-gold font-display text-[15px] text-champagne-bronze-deep"
                  >
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-sans text-[15px] font-semibold text-ink">{s.title}</h3>
                    <p className="mt-0.5 font-sans text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="font-display text-[26px] font-semibold text-ink">Good to know</h2>
            <ul className="mt-5 divide-y divide-champagne-200 border-y border-champagne-200">
              {GOOD_TO_KNOW.map((line) => (
                <li key={line} className="py-3 font-sans text-[15px] leading-relaxed text-ink-soft">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

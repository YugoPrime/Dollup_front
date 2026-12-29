import type { Metadata } from "next";
import Link from "next/link";
import { CopyableField } from "@/components/checkout/PaymentInstructions";
import { VoucherCard } from "@/components/gift-voucher/VoucherCard";
import { formatRs, GIFT_VOUCHER_PATH, voucherDateLabel, type PublicVoucher } from "@/lib/gift-voucher";
import { getVoucher } from "@/lib/gift-voucher-server";
import { PAYMENT_INFO } from "@/lib/payment-info";
import { CopyCode, ShareVoucher } from "./VoucherActions";

// A private link worth money: always rendered fresh, never indexed.
export const dynamic = "force-dynamic";

const OG_TITLE = "A Doll Up Boutique gift voucher";
const OG_DESCRIPTION = "Open it to see your voucher.";

// Generic on purpose: the WhatsApp preview must not spoil the gift or show a
// name. Explicit openGraph/twitter so nothing else can leak in.
export const metadata: Metadata = {
  title: "Your gift voucher",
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

const BUTTON =
  "inline-flex min-h-[48px] items-center justify-center rounded-md bg-ink px-6 font-sans text-[16px] font-semibold text-white transition-colors hover:bg-ink-soft";
const LINK = "font-semibold text-champagne-bronze-deep underline underline-offset-4 hover:text-ink";

const whatsApp = (text: string) =>
  `https://wa.me/${PAYMENT_INFO.whatsapp_digits}?text=${encodeURIComponent(text)}`;

export default async function VoucherPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const voucher = await getVoucher(token);

  if (!voucher) {
    return (
      <Frame title="We can't find this voucher">
        <Text>
          Check that you opened the whole link. If it still doesn&apos;t work,{" "}
          <a href={whatsApp("Hi! My gift voucher link doesn't open.")} target="_blank" rel="noopener noreferrer" className={LINK}>
            message us on WhatsApp
          </a>
          .
        </Text>
      </Frame>
    );
  }
  if (voucher.status === "pending") return <Pending voucher={voucher} />;
  if (voucher.status === "active") return <Ready voucher={voucher} token={token} buyer={query.buyer === "1"} />;
  return <Over voucher={voucher} />;
}

function Frame({ title, card, children }: { title: string; card?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-cream px-5 pb-16 pt-10 md:px-8 md:pb-24 md:pt-14">
      <div
        className={
          card
            ? "mx-auto grid max-w-[1000px] items-start gap-10 lg:grid-cols-[440px_1fr] lg:gap-16"
            : "mx-auto max-w-[560px] text-center"
        }
      >
        {card ? <div>{card}</div> : null}
        <div className={card ? "mx-auto w-full max-w-[440px] lg:mx-0 lg:max-w-none lg:pt-4" : ""}>
          <h1 className="break-words font-display text-[32px] font-semibold leading-[1.1] text-ink md:text-[40px]">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

function Text({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 font-sans text-[16px] leading-relaxed text-ink-soft">{children}</p>;
}

function Card({ voucher, stub, muted }: { voucher: PublicVoucher; stub: React.ReactNode; muted?: boolean }) {
  return (
    <VoucherCard
      amount={voucher.amount_mur}
      recipient={voucher.recipient_name}
      sender={voucher.sender_name}
      message={voucher.message}
      stub={stub}
      muted={muted}
    />
  );
}

/** Only the buyer has the link at this point: how to pay. */
function Pending({ voucher }: { voucher: PublicVoucher }) {
  const amount = formatRs(voucher.amount_mur);
  return (
    <Frame
      title={`Now send ${amount}`}
      card={
        <Card
          voucher={voucher}
          stub={
            <p className="font-sans text-[14px] text-ink-soft">
              The code appears here once we receive your payment.
            </p>
          }
        />
      }
    >
      <Text>By MCB Juice or bank transfer, to this account. Put the reference in the description.</Text>
      <div className="mt-5 grid gap-2">
        <CopyableField label="Account name" value={PAYMENT_INFO.account_name} />
        <CopyableField label={`Account number (${PAYMENT_INFO.bank})`} value={PAYMENT_INFO.account_number} />
        <CopyableField label="Amount" value={amount} copyValue={String(voucher.amount_mur)} />
        <CopyableField label="Reference" value={voucher.reference} />
      </div>
      <a
        href={whatsApp(`Hi! Sending the payment screenshot for gift voucher ${voucher.reference}.`)}
        target="_blank"
        rel="noopener noreferrer"
        className={`${BUTTON} mt-5 w-full`}
      >
        Send the screenshot on WhatsApp
      </a>
      <Text>
        Once we see your payment, we email you the voucher to pass on. You can also come back to this page: the code
        will be on it.
      </Text>
    </Frame>
  );
}

function Ready({ voucher, token, buyer }: { voucher: PublicVoucher; token: string; buyer: boolean }) {
  const partly = voucher.balance_mur < voucher.amount_mur;
  const title = buyer
    ? "Your voucher is ready to give"
    : partly
      ? `${formatRs(voucher.balance_mur)} left to spend`
      : voucher.recipient_name
        ? `${voucher.recipient_name}, this is for you`
        : "This is for you";
  return (
    <Frame
      title={title}
      card={
        <Card
          voucher={voucher}
          stub={
            <>
              <CopyCode code={voucher.code ?? ""} />
              <p className="mt-3 font-sans text-[14px] text-ink-soft">
                {partly ? (
                  <>
                    <span className="font-semibold text-ink">{formatRs(voucher.balance_mur)} left.</span>{" "}
                  </>
                ) : null}
                Valid until {voucherDateLabel(voucher.expires_at)}
              </p>
            </>
          }
        />
      }
    >
      {buyer ? (
        <ShareVoucher token={token} recipient={voucher.recipient_name} amount={voucher.amount_mur} />
      ) : (
        <>
          <Text>Pick anything you like, then use your code to pay.</Text>
          <Link href="/shop" className={`${BUTTON} mt-6 w-full sm:w-auto`}>
            Shop Doll Up
          </Link>
        </>
      )}
      <h2 className="mt-9 font-display text-[22px] font-semibold text-ink">{buyer ? "How they use it" : "How to use it"}</h2>
      <ul className="mt-3 divide-y divide-champagne-200 border-y border-champagne-200 font-sans text-[15px] leading-relaxed text-ink-soft">
        <li className="py-3">
          <span className="font-semibold text-ink">On the website:</span>{" "}
          at checkout, type the code in the box
          &ldquo;Promo code or gift voucher&rdquo;, just above your total.
        </li>
        <li className="py-3">
          <span className="font-semibold text-ink">By message:</span> order on Instagram, Facebook or WhatsApp and send
          us the code.
        </li>
        <li className="py-3">Anything left over stays on the voucher for next time.</li>
      </ul>
    </Frame>
  );
}

function Over({ voucher }: { voucher: PublicVoucher }) {
  const { title, line } = {
    used: { title: "This voucher has been spent", line: "Everything on it has been used. We hope the pieces are loved." },
    expired: {
      title: "This voucher has expired",
      line: `It was valid until ${voucherDateLabel(voucher.expires_at)}.`,
    },
    cancelled: { title: "This voucher was cancelled", line: "It can't be used any more." },
  }[voucher.status as "used" | "expired" | "cancelled"];
  return (
    <Frame
      title={title}
      card={
        <Card
          voucher={voucher}
          muted
          stub={<p className="font-sans text-[14px] text-ink-soft">{line}</p>}
        />
      }
    >
      <Text>
        Something not right?{" "}
        <a
          href={whatsApp(`Hi! I have a question about gift voucher ${voucher.reference}.`)}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          Message us on WhatsApp
        </a>{" "}
        with the reference {voucher.reference}.
      </Text>
      <Link href={voucher.status === "used" ? "/shop" : GIFT_VOUCHER_PATH} className={`${BUTTON} mt-6 w-full sm:w-auto`}>
        {voucher.status === "used" ? "See what's new" : "Give a new voucher"}
      </Link>
    </Frame>
  );
}

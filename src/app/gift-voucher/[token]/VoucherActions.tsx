"use client";

import { useState, useSyncExternalStore } from "react";
import { GIFT_VOUCHER_PATH, voucherShareUrl } from "@/lib/gift-voucher";

function useCopy(text: string) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  }
  return { state, copy };
}

export function CopyCode({ code }: { code: string }) {
  const { state, copy } = useCopy(code);
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="select-all whitespace-nowrap font-sans text-[19px] font-semibold tracking-[0.06em] text-ink [font-variant-numeric:tabular-nums] sm:text-[22px]">
        {code}
      </p>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-[44px] items-center rounded-md border-[1.5px] border-champagne-bronze px-5 font-sans text-[15px] font-semibold text-champagne-bronze-deep transition-colors hover:bg-champagne-50"
      >
        <span aria-live="polite">
          {state === "copied" ? "Code copied" : state === "failed" ? "Press and hold the code to copy" : "Copy the code"}
        </span>
      </button>
    </div>
  );
}

const noChange = () => () => {};

export function ShareVoucher({ token, recipient, amount }: { token: string; recipient: string; amount: number }) {
  // The address the buyer is on, without "?buyer=1": the friend opens the gift, not this screen.
  const origin = useSyncExternalStore(noChange, () => window.location.origin, () => "https://dollupboutique.com");
  const url = `${origin}${GIFT_VOUCHER_PATH}/${token}`;
  const { state, copy } = useCopy(url);
  return (
    <>
      <p className="mt-3 font-sans text-[16px] leading-relaxed text-ink-soft">
        Send it now, or keep it for the day. {recipient || "Your friend"} opens the link and sees the voucher with your
        message.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <a
          href={voucherShareUrl({ recipient_name: recipient, amount_mur: amount, url })}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[48px] items-center justify-center rounded-md bg-ink px-6 font-sans text-[16px] font-semibold text-white transition-colors hover:bg-ink-soft"
        >
          Send on WhatsApp
        </a>
        <button
          type="button"
          onClick={copy}
          className="inline-flex min-h-[48px] items-center justify-center rounded-md border-[1.5px] border-ink px-6 font-sans text-[16px] font-semibold text-ink transition-colors hover:bg-white"
        >
          <span aria-live="polite">
            {state === "copied" ? "Link copied" : state === "failed" ? "Copying didn't work" : "Copy the link"}
          </span>
        </button>
      </div>
      <p className="mt-3 font-sans text-[14px] text-ink-muted">
        Anyone with this link can spend the voucher, so only send it to the person it&apos;s for.
      </p>
    </>
  );
}

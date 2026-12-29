import { formatRs } from "@/lib/gift-voucher";

/**
 * The voucher itself, drawn as a ticket: the gift on top, a tear line, then a
 * stub with the code. Same card while buying (live preview) and on the private
 * page. Ticket edges and the bow's drawing line: `.voucher-*` in globals.css.
 */
export function VoucherCard({
  amount,
  recipient,
  sender,
  message,
  stub,
  muted = false,
}: {
  amount: number | null;
  recipient: string;
  sender: string;
  message: string;
  stub: React.ReactNode;
  /** Used, expired or cancelled: still readable, visibly over. */
  muted?: boolean;
}) {
  return (
    <div
      className={`mx-auto w-full max-w-[440px] text-center [filter:drop-shadow(0_1px_1px_rgba(148,106,59,0.25))_drop-shadow(0_14px_24px_rgba(148,106,59,0.14))] ${muted ? "opacity-70 grayscale-[0.4]" : ""}`}
    >
      <div className="voucher-body rounded-t-[20px] bg-gradient-to-b from-champagne-50 to-cream-50 p-3 pb-0">
        <div className="rounded-t-[12px] border border-b-0 border-champagne-gold/70 px-5 pb-7 pt-6 sm:px-8">
          <p className="font-display text-[19px] font-semibold leading-none text-ink">Doll Up Boutique</p>

          <div className="mt-4 flex items-center gap-1" aria-hidden="true">
            <span className="h-[5px] flex-1 border-y border-champagne-gold/80" />
            <Bow />
            <span className="h-[5px] flex-1 border-y border-champagne-gold/80" />
          </div>

          <p className="mt-3 font-display text-[17px] italic leading-none text-champagne-bronze-deep">Gift voucher</p>
          <p className="mt-2 font-display text-[52px] font-semibold leading-none text-ink sm:text-[60px]">
            {amount ? formatRs(amount) : "Rs —"}
          </p>

          {recipient ? (
            <p className="mt-5 break-words font-sans text-[15px] text-ink">
              For <span className="font-semibold">{recipient}</span>
            </p>
          ) : null}
          {message ? (
            <p className="mx-auto mt-3 max-w-[32ch] whitespace-pre-line break-words font-display text-[16px] italic leading-relaxed text-ink-soft">
              {message}
            </p>
          ) : null}
          {sender ? (
            <p className="mt-3 break-words font-sans text-[15px] text-ink">
              From <span className="font-semibold">{sender}</span>
            </p>
          ) : null}
        </div>
      </div>
      <div className="voucher-stub rounded-b-[20px] bg-cream-50 px-3 pb-3">
        <div className="rounded-b-[12px] border border-t-0 border-champagne-gold/70 px-5 pb-5 sm:px-8">
          <div aria-hidden="true" className="-mx-5 border-t border-dashed border-champagne-bronze/50 sm:-mx-8" />
          <div className="pt-5">{stub}</div>
        </div>
      </div>
    </div>
  );
}

function Bow() {
  return (
    <svg viewBox="0 0 120 58" width="92" height="44" fill="none" className="voucher-bow shrink-0 text-champagne-gold">
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path pathLength={1} d="M54 22C42 4 12 0 10 18s30 20 44 8" />
        <path pathLength={1} d="M66 22C78 4 108 0 110 18s-30 20-44 8" />
        <path pathLength={1} d="M55 29c-4 11-12 19-22 25l1-9" />
        <path pathLength={1} d="M65 29c4 11 12 19 22 25l-1-9" />
        <rect pathLength={1} x="53.5" y="17" width="13" height="13" rx="4.5" />
      </g>
    </svg>
  );
}

import { ShoppingBag } from "lucide-react";

export type BagPillProps = {
  className: string;
  priceLabel: string;
  label: string;
  tone: string;
  disabled: boolean;
  onClick: () => void;
};

// The site's Add to Bag pill: price chip on the left, label on the right.
export function BagPill({ className, priceLabel, label, tone, disabled, onClick }: BagPillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-full items-center gap-3 rounded-full p-1.5 font-sans text-[13px] font-bold uppercase tracking-[0.14em] text-white transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-700 disabled:cursor-not-allowed disabled:opacity-70 ${tone} ${className}`}
    >
      <span
        className="flex items-center justify-center rounded-full bg-blush-200 px-5 py-3 font-display text-[15px] font-semibold normal-case tracking-normal text-coral-700"
        style={{ boxShadow: "inset 0 1px 2px rgba(0,0,0,0.08)" }}
      >
        {priceLabel}
      </span>
      <span className="flex flex-1 items-center justify-center gap-2 pr-3" aria-live="polite">
        <ShoppingBag size={16} strokeWidth={2} aria-hidden />
        <span>{label}</span>
      </span>
    </button>
  );
}

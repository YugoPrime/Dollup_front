/** Tied satin bow. The knot sits at 50% across, 34.5% down, so `top` = crossing minus 34.5% of the height. */
export function Bow({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 58"
      className={`absolute z-[3] overflow-visible drop-shadow-[0_3px_4px_rgba(120,40,28,0.22)] ${className}`}
    >
      <path className="fill-coral-700" d="M37 22 23 53l8-4 4 7 8-31ZM43 22l14 31-8-4-4 7-8-31Z" />
      <path
        className="fill-coral-500"
        d="M40 20C30 3 8-1 5 12 2 26 26 31 40 20ZM40 20C50 3 72-1 75 12 78 26 54 31 40 20Z"
      />
      <path
        className="fill-coral-700"
        opacity=".5"
        d="M38 20C30 12 17 9 13 14 11 20 26 24 38 20ZM42 20C50 12 63 9 67 14 69 20 54 24 42 20Z"
      />
      <path
        className="fill-none stroke-coral-450"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity=".9"
        d="M9 10C13 5 22 5 29 9M71 10C67 5 58 5 51 9"
      />
      <rect className="fill-coral-500 stroke-coral-700" strokeWidth="1.2" x="33.5" y="12.5" width="13" height="15" rx="5" />
    </svg>
  );
}

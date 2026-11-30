// Festive homepage hero, look B "champagne baubles" (picked by Rahvi on
// 30 Nov 2026; spec docs/superpowers/specs/2026-11-30-festive-hero-design.md).
// No hooks: FestiveCopy renders on the server (HeroBento) and BaubleDecor
// inside the client HeroShell. Every animation (fx-*) only runs under
// prefers-reduced-motion: no-preference (globals.css).

import Link from "next/link";

function Arrow() {
  return (
    <span aria-hidden className="hero-cta-arrow inline-block">
      -&gt;
    </span>
  );
}

function GoldDust({ tone = "#D4B47A" }: { tone?: string }) {
  // 9 specks, each drifting up on its own slow loop (fx-dust).
  const specks = [
    [8, 78, 3, 0], [17, 40, 2, 3.5], [29, 86, 2, 7], [41, 22, 3, 1.5], [53, 64, 2, 9],
    [64, 30, 3, 5], [76, 82, 2, 2.5], [86, 48, 3, 8], [94, 18, 2, 4.5],
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {specks.map(([left, top, size, delay], i) => (
        <span
          key={i}
          className="fx-dust absolute rounded-full"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            width: size,
            height: size,
            background: tone,
            boxShadow: `0 0 6px ${tone}`,
            animationDelay: `${delay}s`,
            opacity: 0.85,
          }}
        />
      ))}
    </div>
  );
}

function Bauble({
  left,
  thread,
  size,
  fill,
  band,
  delay,
}: {
  left: string;
  thread: number;
  size: number;
  fill: string;
  band?: string;
  delay: number;
}) {
  return (
    <div className="fx-sway absolute top-0" style={{ left, animationDelay: `${delay}s` }}>
      <span className="mx-auto block w-px bg-[#D4B47A]" style={{ height: thread }} />
      <span className="mx-auto block h-[7px] w-[10px] rounded-[2px] border border-[#B8945A] bg-[#D4B47A]" />
      <span
        className="relative mx-auto -mt-px block overflow-hidden rounded-full border border-[#D4B47A]/70"
        style={{ width: size, height: size, background: fill, boxShadow: "0 8px 18px rgba(148,106,59,0.18)" }}
      >
        {band && <span className="absolute inset-x-0 top-[44%] h-[14%]" style={{ background: band }} />}
        <span className="absolute left-[22%] top-[18%] h-[26%] w-[20%] rounded-full bg-white/70 blur-[1px]" />
      </span>
    </div>
  );
}

/** Baubles on gold threads + gold dust, behind the hero content. */
export function BaubleDecor() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {/* phone: two small baubles top-right; desktop: three over the gap between copy and tiles */}
      <div className="absolute inset-0 md:hidden">
        <Bauble left="78%" thread={30} size={30} fill="radial-gradient(circle at 35% 30%, #FFF6EC, #E7C9A0 60%, #C9A46A)" delay={0} />
        <Bauble left="89%" thread={58} size={24} fill="radial-gradient(circle at 35% 30%, #FFF1EE, #F2C9BF 60%, #E2A597)" delay={1.6} />
      </div>
      <div className="absolute inset-0 hidden md:block">
        <Bauble left="35%" thread={34} size={46} fill="radial-gradient(circle at 35% 30%, #FFF6EC, #E7C9A0 60%, #C9A46A)" delay={0} />
        <Bauble left="40.5%" thread={92} size={34} fill="radial-gradient(circle at 35% 30%, #FFF1EE, #F2C9BF 60%, #E2A597)" delay={1.4} />
        <Bauble left="45%" thread={54} size={40} fill="radial-gradient(circle at 35% 30%, #FFFFFF, #F6EBDD 65%, #E7D3C4)" band="linear-gradient(90deg,#C9A46A,#F3E6D3,#C9A46A)" delay={2.6} />
      </div>
      <GoldDust tone="#C9A46A" />
    </div>
  );
}

/**
 * "The Festive Collection" copy. `compact` (phones while the advent card
 * sits above the hero, 1–24 Dec): no paragraph and a smaller title below md,
 * so the photos start higher. md and up is unchanged.
 */
export function FestiveCopy({
  collectionHref,
  compact,
}: {
  collectionHref: string;
  compact: boolean;
}) {
  return (
    <div className="relative z-[2]">
      <p className="flex items-center gap-2 font-sans text-[11px] font-bold uppercase tracking-[0.24em] text-[#946A3B]">
        <span aria-hidden>✦</span> Christmas is coming <span aria-hidden>✦</span>
      </p>
      <h1
        className={`mt-4 font-display leading-[0.95] tracking-[-1.2px] text-ink md:text-[70px] ${
          compact ? "text-[38px]" : "text-[50px]"
        }`}
      >
        The Festive
        <br />
        <em className="fx-foil bg-[linear-gradient(100deg,#946A3B_0%,#946A3B_40%,#E2C48E_50%,#946A3B_60%,#946A3B_100%)] bg-clip-text pr-2 text-transparent">
          Collection
        </em>
      </h1>
      <span aria-hidden className="fx-draw mt-5 block h-px w-28 bg-[#D4B47A]" />
      <p
        className={`mt-4 max-w-[360px] font-sans text-[14px] leading-[1.55] text-ink-soft ${
          compact ? "hidden md:block" : ""
        }`}
      >
        New dresses, lingerie &amp; beachwear for the party season, just landed. Delivered island-wide, pay on delivery.
      </p>
      <div className={`flex flex-wrap gap-3 ${compact ? "mt-4 md:mt-6" : "mt-6"}`}>
        <Link
          href={collectionHref}
          className="hero-cta group relative overflow-hidden rounded-full bg-ink px-6 py-3.5 font-sans text-[11px] font-bold uppercase tracking-[0.12em] text-white shadow-[0_6px_16px_rgba(26,18,18,0.18)] transition-colors hover:bg-ink-soft"
        >
          <span className="relative z-10 inline-flex items-center gap-1.5">
            Shop the collection <Arrow />
          </span>
        </Link>
        <Link
          href="/advent"
          className="rounded-full border border-ink/70 bg-white/60 px-6 py-3.5 font-sans text-[11px] font-bold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-white"
        >
          Advent calendar
        </Link>
      </div>
    </div>
  );
}

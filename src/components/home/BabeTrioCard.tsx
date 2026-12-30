"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BagPill } from "@/components/cart/BagPill";
import { useCart } from "@/components/cart/CartProvider";
import {
  glueAddOn,
  pickVariants,
  remainingAdds,
  shadeOptions,
  sizeOptions,
  type BraSize,
  type Shade,
  type TrioOffer,
  type TrioProduct,
} from "@/lib/babe-trio";
import { formatPrice } from "@/lib/format";

const SWATCH: Record<Shade, string> = { Nude: "#E3B9A3", Black: "#1A1212" };
const rs = (n: number) => formatPrice(n, "mur");
const EYEBROW = "font-sans text-[11px] font-bold uppercase tracking-[0.2em]";

function Choice<T extends string>({
  legend,
  options,
  value,
  onChange,
  swatches,
  firstRef,
}: {
  legend: string;
  options: { value: T; available: boolean }[];
  value: T | null;
  onChange: (v: T) => void;
  swatches?: Record<string, string>;
  /** The first choice that can be picked: focus lands here when a pick is missing. */
  firstRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const name = useId();
  const firstAvailable = options.find((o) => o.available)?.value;
  return (
    <fieldset className="flex items-center gap-2">
      <legend className="float-left mr-1 font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
        {legend}
      </legend>
      {options.map((o) => (
        <label key={o.value} className={o.available ? "cursor-pointer" : "cursor-not-allowed"}>
          <input
            ref={o.value === firstAvailable ? firstRef : undefined}
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={!o.available}
            onChange={() => onChange(o.value)}
            className="peer sr-only"
          />
          <span className="flex min-h-11 items-center gap-2 rounded-full border border-champagne-200 px-3.5 font-sans text-[13px] font-semibold text-ink-soft transition-colors peer-checked:border-ink peer-checked:bg-white peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-coral-700 peer-disabled:border-dashed peer-disabled:text-ink-muted peer-disabled:line-through motion-reduce:transition-none">
            {swatches ? (
              <span aria-hidden className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: swatches[o.value] }} />
            ) : null}
            {o.value}
            {o.available ? null : <span className="sr-only"> (sold out)</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The Babe Trio: three pieces for one price, one shade for all three, her bra size, and a tick for the Body Glue.
 * The price in the bag comes from Medusa's promotions (BABE-TRIO-*); this card adds the pieces one after the other.
 */
export function BabeTrioCard({
  offer,
  glue,
  shade,
  onShade,
}: {
  offer: TrioOffer;
  glue: TrioProduct | null;
  shade: Shade;
  onShade: (s: Shade) => void;
}) {
  const { addItem, loading: cartLoading } = useCart();
  const titleId = useId();
  // No size is picked for her: a default would send the wrong size to whoever doesn't look.
  const [size, setSize] = useState<BraSize | null>(null);
  const [withGlue, setWithGlue] = useState(false);
  const [needSize, setNeedSize] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstSize = useRef<HTMLInputElement | null>(null);
  // What went into the bag in an attempt that failed half-way, so the next press only adds the rest.
  const done = useRef<{ key: string; ids: Set<string> }>({ key: "", ids: new Set() });
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (addedTimer.current) clearTimeout(addedTimer.current);
  }, []);

  const sizes = sizeOptions(offer, shade);
  const addOn = glueAddOn(glue, offer.price);
  const takesGlue = withGlue && addOn != null;
  const total = offer.price + (takesGlue ? addOn.price : 0);

  const pickShade = (next: Shade) => {
    onShade(next);
    setError(null);
    // A size that the new shade doesn't have is dropped, so she picks again.
    if (size && !sizeOptions(offer, next).some((s) => s.size === size && s.available)) setSize(null);
  };
  const pickSize = (next: BraSize) => {
    setSize(next);
    setNeedSize(false);
    setError(null);
  };

  const handleAdd = async () => {
    if (!size) {
      setNeedSize(true);
      firstSize.current?.focus();
      return;
    }
    const trio = pickVariants(offer, shade, size);
    if (!trio) {
      setError("That shade and size just sold out. Pick another one.");
      return;
    }
    const plan = takesGlue ? [...trio, addOn.variantId] : trio;
    const key = plan.join("|");
    if (done.current.key !== key) done.current = { key, ids: new Set() };
    setError(null);
    setAdding(true);
    try {
      // One after the other: each add reads the bag the previous one left.
      for (const id of remainingAdds(plan, done.current.ids)) {
        await addItem(id, 1);
        done.current.ids.add(id);
      }
      done.current = { key: "", ids: new Set() };
      setAdded(true);
      if (addedTimer.current) clearTimeout(addedTimer.current);
      addedTimer.current = setTimeout(() => setAdded(false), 2000);
    } catch (e) {
      // Nothing went in: say why (a pre-order bag, a sold-out piece). Some went in: they stay, say so.
      setError(
        done.current.ids.size === 0
          ? e instanceof Error && e.message
            ? e.message
            : "Could not add to bag"
          : "Could not add everything. Check your bag and try again.",
      );
    } finally {
      setAdding(false);
    }
  };

  const busy = adding || cartLoading;
  const label = busy ? "Adding…" : added ? "Added" : takesGlue ? "Add all four" : "Add the trio";

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="mt-4 rounded-2xl border border-champagne-gold/70 bg-champagne-50 p-4 pb-2 md:mt-5 lg:p-5 lg:pb-2.5"
    >
      <div className="flex items-center gap-4">
        <div className="flex shrink-0 -space-x-4">
          {offer.slots.map((slot) => {
            const product = slot.products.find((p) => p.variants.some((v) => v.inStock && v.shade === shade)) ?? slot.products[0];
            return (
              <span
                key={slot.key}
                className="relative block h-14 w-14 overflow-hidden rounded-full border-2 border-champagne-50 bg-white lg:h-16 lg:w-16"
              >
                {product?.photos[shade] ? (
                  <Image
                    src={product.photos[shade]}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                    style={{ objectPosition: product.pos[shade] }}
                  />
                ) : null}
              </span>
            );
          })}
        </div>
        <div className="min-w-0 flex-1">
          <p id={titleId} className={`${EYEBROW} whitespace-nowrap text-champagne-bronze-deep`}>
            The Babe Trio
          </p>
          <p className="mt-1 font-display text-[22px] leading-[1.1] text-ink lg:text-[26px]">
            All three for <span className="italic text-coral-700">{rs(offer.price)}</span>
          </p>
          <p className="mt-1 font-sans text-[13px] text-ink-soft">
            <s className="text-ink-muted">
              <span className="sr-only">was </span>
              {rs(offer.full)}
            </s>{" "}
            · you save {rs(offer.save)}
          </p>
        </div>
      </div>

      {addOn && glue ? (
        <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-champagne-200 bg-cream-50 p-2 pr-3.5">
          <span className="relative block h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white">
            <Image src={glue.photos[shade]} alt="" fill sizes="44px" className="object-cover" style={{ objectPosition: glue.pos[shade] }} />
          </span>
          <span className="min-w-0 flex-1 font-sans text-[13px] leading-[1.35] text-ink">
            <span className="font-bold">Slipping?</span> Add the {glue.title.replace(/,.*$/, "")}
            <span className="block text-ink-muted">
              + {rs(addOn.price)}
              {addOn.freeDelivery ? <span className="font-semibold text-coral-700"> · delivery becomes free</span> : null}
            </span>
          </span>
          <input
            type="checkbox"
            checked={withGlue}
            onChange={(e) => {
              setWithGlue(e.target.checked);
              setError(null);
            }}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-ink-muted bg-white text-transparent peer-checked:border-coral-700 peer-checked:bg-coral-700 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-coral-700"
          >
            <Check size={15} strokeWidth={3} />
          </span>
        </label>
      ) : null}

      <div className="mt-4 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
          <Choice
            legend="Shade"
            options={shadeOptions(offer).map((o) => ({ value: o.shade, available: o.available }))}
            value={shade}
            onChange={pickShade}
            swatches={SWATCH}
          />
          <Choice
            legend="Bra size"
            options={sizes.map((o) => ({ value: o.size, available: o.available }))}
            value={size}
            onChange={pickSize}
            firstRef={firstSize}
          />
        </div>
        <BagPill
          className="flex lg:w-auto lg:min-w-[272px]"
          priceLabel={rs(total)}
          label={label}
          tone={added ? "bg-emerald-600" : "bg-coral-700 hover:bg-coral-900"}
          disabled={busy}
          onClick={handleAdd}
        />
      </div>
      {/* Always there, so nothing moves when a message appears. */}
      <p role="alert" className="mt-1.5 min-h-[18px] font-sans text-[13px] font-semibold leading-[18px] text-coral-700">
        {needSize ? "Pick your bra size" : error}
      </p>
    </div>
  );
}

"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { HttpTypes } from "@medusajs/types";
import { useCart } from "@/components/cart/CartProvider";
// import { SizeRecommender } from "@/components/product/SizeRecommender"; // paused — re-enable when ready
import { formatPrice, getDisplayPrice, formatDiscountPercent } from "@/lib/format";
import { toggleWishlist, useIsInWishlist } from "@/lib/wishlist-client";
import { trackViewItem } from "@/lib/analytics";
import { colorNameToHex } from "@/lib/colors";
import { PDP_SELECT_SIZE_EVENT } from "@/components/product/PdpQuickInfoMobile";
import { PDP_COLOR_CHANGE_EVENT } from "@/components/product/ProductGallery";
import { MessageCircle } from "lucide-react";
import { useAdventPdp } from "@/components/advent/AdventPrice";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { inStockShipsLine } from "@/lib/checkout";
import { restockWhatsAppUrl } from "@/lib/restock";

type Product = HttpTypes.StoreProduct;
const LOW_STOCK_THRESHOLD = 5;

export function ProductBuy({
  product,
  freeShippingThreshold,
  sizeChartHtml,
  initialNow,
}: {
  product: Product;
  freeShippingThreshold: number;
  sizeChartHtml?: string | null;
  initialNow: number;
}) {
  const { addItem, loading } = useCart();
  const wished = useIsInWishlist(product.id);
  const options = useMemo(() => product.options ?? [], [product.options]);
  const variants = useMemo(() => product.variants ?? [], [product.variants]);

  // Pick the first IN-STOCK variant as the default selection. Falling back to
  // variants[0] when every variant is sold out keeps the page renderable so
  // SEO / direct-link visitors still see the product (the CTA stays disabled).
  // Without this, a product whose first variant happens to be sold out (e.g.
  // 2XL-Green on a trench coat where XL-Cream is still in stock) lands the
  // shopper on "Sold Out" even though something is available.
  const initialOptions = useMemo(() => {
    const firstInStock = variants.find((v) => isVariantBuyable(v));
    const v = firstInStock ?? variants[0];
    const map: Record<string, string> = {};
    v?.options?.forEach((o) => {
      if (o.option_id) map[o.option_id] = o.value ?? "";
    });
    return map;
  }, [variants]);

  const [selected, setSelected] = useState<Record<string, string>>(initialOptions);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const matchedVariant = useMemo(() => {
    if (!options.length) return variants[0] ?? null;
    return (
      variants.find((v) =>
        v.options?.every((o) => (o.option_id ? selected[o.option_id] === o.value : true)),
      ) ?? null
    );
  }, [variants, options, selected]);

  const price = matchedVariant ? getDisplayPrice({ variants: [matchedVariant] }) : getDisplayPrice(product);
  const inStock = matchedVariant && isVariantBuyable(matchedVariant);
  const lowStockQty =
    matchedVariant?.manage_inventory &&
    matchedVariant.inventory_quantity != null &&
    matchedVariant.inventory_quantity > 0 &&
    matchedVariant.inventory_quantity < LOW_STOCK_THRESHOLD
      ? matchedVariant.inventory_quantity
      : null;
  const discountPct = formatDiscountPercent(price.amount, price.original);
  const doorHit = useAdventPdp({
    amount: price.amount,
    categoryHandles: (product.categories ?? []).map((c) => c.handle),
    productId: product.id,
    discountable: product.discountable,
    initialNow,
    soldOut: matchedVariant
      ? matchedVariant.manage_inventory === true && (matchedVariant.inventory_quantity ?? 0) <= 0
      : false,
  });

  // Shared clock: "Ships in 1-2 days" turns into "Ships from Thu 14 Jan" during the break.
  const now = useAdventNow(initialNow);

  const colorOption = options.find((o) => (o.title ?? "").toLowerCase() === "color");
  const sizeOption = options.find((o) => (o.title ?? "").toLowerCase() === "size");
  // "Size M, Colour Black" — what the shopper is asking to be notified about.
  const selectedSummary = options
    .map((o) => (selected[o.id] ? `${o.title}: ${selected[o.id]}` : null))
    .filter(Boolean)
    .join(", ");
  const otherOptions = options.filter((o) => o !== colorOption && o !== sizeOption);

  // Globally-available values per option: a value is kept only if at least
  // ONE variant carrying it has stock (ignoring current sibling selections).
  // Used to fully HIDE sold-out swatches/pills — the customer never sees a
  // color or size that has zero buyable variants anywhere.
  // Per-option in-context disabling is still handled by `disabledByOption`
  // further down for combos that are temporarily incompatible with the
  // current selection but available under another sibling pick.
  const globallyAvailableByOption = useMemo(() => {
    const result: Record<string, Set<string>> = {};
    for (const opt of options) {
      const avail = new Set<string>();
      for (const v of variants) {
        if (!isVariantBuyable(v)) continue;
        for (const o of v.options ?? []) {
          if (o.option_id === opt.id && o.value) avail.add(o.value);
        }
      }
      result[opt.id] = avail;
    }
    return result;
  }, [options, variants]);

  // Every option value is rendered. Sold-out ones come back from
  // `disabledByOption` as disabled + struck, so a shopper can see the dress
  // exists in S and XL (and ask to be notified) instead of concluding it only
  // comes in M and L. `globallyAvailableByOption` is kept for the restock
  // prompt below.
  const visibleValues = (opt: { id: string; values?: Array<{ value?: string | null }> | null }) =>
    (opt.values ?? []).map((v) => v.value).filter(Boolean) as string[];

  const sizeValues = useMemo(
    () => (sizeOption ? visibleValues(sizeOption) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sizeOption, globallyAvailableByOption],
  );
  const candidateSizeValues = useMemo(() => {
    if (!sizeOption) return [];
    const sizeOptionId = sizeOption.id;
    const candidates = new Set<string>();

    for (const variant of variants) {
      let sizeValue: string | null = null;
      let matchesSelectedOptions = true;
      for (const option of variant.options ?? []) {
        if (!option.option_id) continue;
        if (option.option_id === sizeOptionId) {
          sizeValue = option.value ?? null;
          continue;
        }

        const selectedValue = selected[option.option_id];
        if (selectedValue && selectedValue !== option.value) {
          matchesSelectedOptions = false;
          break;
        }
      }

      if (matchesSelectedOptions && sizeValue) candidates.add(sizeValue);
    }

    return sizeValues.filter((size) => candidates.has(size));
  }, [selected, sizeOption, sizeValues, variants]);

  // For each option (color, size, …), the set of values whose ALL variant
  // combinations are sold out given the currently-selected OTHER options.
  // Disabled values get a struck-through / faded swatch so the shopper sees
  // "this color is gone" instead of just hitting Sold Out after they click.
  // Per-option: ignore the option's own current selection when narrowing —
  // i.e. for "color" availability we don't lock the size to the current pick,
  // so a customer with size=2XL still sees that cream is in stock at XL.
  const disabledByOption = useMemo(() => {
    const result: Record<string, Set<string>> = {};
    for (const opt of options) {
      const disabled = new Set<string>();
      const values = (opt.values ?? []).map((v) => v.value).filter(Boolean) as string[];
      for (const val of values) {
        const hasInStock = variants.some((v) => {
          let matches = true;
          let ownMatches = false;
          for (const o of v.options ?? []) {
            if (!o.option_id) continue;
            if (o.option_id === opt.id) {
              if (o.value !== val) {
                matches = false;
                break;
              }
              ownMatches = true;
              continue;
            }
            const sel = selected[o.option_id];
            if (sel && sel !== o.value) {
              matches = false;
              break;
            }
          }
          return matches && ownMatches && isVariantBuyable(v);
        });
        if (!hasInStock) disabled.add(val);
      }
      result[opt.id] = disabled;
    }
    return result;
  }, [options, variants, selected]);

  // The mobile quick-info pill row sits above the gallery and fires this event
  // so a tap there preselects the size and scrolls to the buy box.
  useEffect(() => {
    if (!sizeOption) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ value?: string }>).detail;
      const value = detail?.value;
      if (!value) return;
      const allowed = (sizeOption.values ?? [])
        .map((v) => v.value)
        .filter(Boolean) as string[];
      if (!allowed.includes(value)) return;
      setSelected((s) => ({ ...s, [sizeOption.id]: value }));
    };
    window.addEventListener(PDP_SELECT_SIZE_EVENT, handler);
    return () => window.removeEventListener(PDP_SELECT_SIZE_EVENT, handler);
  }, [sizeOption]);

  // Broadcast the current colour selection to ProductGallery so the hero
  // image set matches what the buy box says. Fires on mount (initial colour)
  // and whenever the customer picks a different swatch.
  useEffect(() => {
    if (!colorOption) return;
    const value = selected[colorOption.id];
    if (!value) return;
    window.dispatchEvent(
      new CustomEvent(PDP_COLOR_CHANGE_EVENT, { detail: { value } }),
    );
  }, [colorOption, selected]);

  // Fire GA4 view_item once per (product, variant) pair. Re-runs on variant
  // change so analytics reflect what the customer is actually looking at.
  const lastViewedRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${product.id}:${matchedVariant?.id ?? "no-variant"}`;
    if (lastViewedRef.current === key) return;
    lastViewedRef.current = key;
    trackViewItem({
      productId: product.id,
      productHandle: product.handle ?? "",
      productTitle: product.title ?? "",
      variantId: matchedVariant?.id,
      variantTitle: matchedVariant?.title ?? undefined,
      category: product.categories?.[0]?.name ?? undefined,
      price: price.amount ?? 0,
      currency: price.currency ?? "MUR",
    });
  }, [product, matchedVariant, price.amount, price.currency]);

  const handleAdd = async () => {
    if (options.some((o) => !selected[o.id])) {
      setError("Please choose every option");
      return;
    }
    if (!matchedVariant) {
      setError("This combination is unavailable");
      return;
    }
    setError(null);
    try {
      await addItem(matchedVariant.id, 1);
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add to bag");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display text-[28px] leading-tight text-ink md:text-[36px]">{product.title}</h1>
      </header>

      {doorHit ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[28px] leading-none text-coral-500 md:text-[36px]">
              {formatPrice(doorHit.price, price.currency)}
            </span>
            <span className="font-sans text-[14px] text-ink-muted line-through md:text-[16px]">
              {formatPrice(price.amount, price.currency)}
            </span>
          </div>
          <p className="font-sans text-[13px] font-semibold text-coral-500">
            Door {doorHit.day} · {doorHit.tonight ? "tonight" : "today"} on the website
          </p>
        </div>
      ) : (
      <div className="flex items-baseline gap-3">
        <span className="font-display text-[28px] leading-none text-coral-500 md:text-[36px]">
          {formatPrice(price.amount, price.currency)}
        </span>
        {price.onSale && (
          <span className="font-sans text-[14px] text-ink-muted line-through md:text-[16px]">
            {formatPrice(price.original, price.currency)}
          </span>
        )}
        {discountPct && (
          <span className="rounded bg-blush-100 px-2 py-1 font-sans text-[11px] font-bold uppercase tracking-wider text-coral-500">
            Save {discountPct.replace("-", "")}
          </span>
        )}
      </div>
      )}

      <p
        className="-mt-3 font-sans text-[12px] font-bold uppercase tracking-wider text-emerald-700"
        aria-live="polite"
      >
        {inStock ? (
          lowStockQty ? (
            <>
              <span aria-hidden="true">⚠ </span>
              {`Only ${lowStockQty} left`}
            </>
          ) : (
            <>
              <span aria-hidden="true">● </span>
              {inStockShipsLine(now)}
            </>
          )
        ) : (
          "Sold out"
        )}
      </p>

      {!inStock ? (
        <a
          href={restockWhatsAppUrl(product.title, selectedSummary)}
          target="_blank"
          rel="noreferrer"
          className="-mt-2 inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-blush-400 bg-white px-4 font-sans text-[13px] font-semibold text-ink transition-colors hover:border-coral-500 hover:text-coral-500"
        >
          <MessageCircle size={16} aria-hidden="true" />
          Notify me when it&apos;s back
        </a>
      ) : null}

      {matchedVariant?.sku && (
        <p className="-mt-2 font-sans text-[12px] uppercase tracking-[0.1em] text-ink-muted">
          SKU: <span className="text-ink">{matchedVariant.sku}</span>
        </p>
      )}

      {colorOption && visibleValues(colorOption).length > 1 && (
        <OptionGroup
          title={`Color${selected[colorOption.id] ? `: ${selected[colorOption.id]}` : ""}`}
          values={visibleValues(colorOption)}
          selected={selected[colorOption.id]}
          onSelect={(v) => setSelected((s) => ({ ...s, [colorOption.id]: v }))}
          variant="color"
          disabledValues={disabledByOption[colorOption.id]}
        />
      )}

      {sizeOption && (
        <>
          <OptionGroup
            title="Size"
            values={sizeValues}
            selected={selected[sizeOption.id]}
            onSelect={(v) => setSelected((s) => ({ ...s, [sizeOption.id]: v }))}
            variant="size"
            disabledValues={disabledByOption[sizeOption.id]}
          />
          {/* SizeRecommender paused — re-enable when ready
          <SizeRecommender
            sizeChartHtml={sizeChartHtml ?? null}
            sizeValues={sizeValues}
            candidateSizes={candidateSizeValues}
            selectedSize={selected[sizeOption.id]}
            onSelectSize={(v) => setSelected((s) => ({ ...s, [sizeOption.id]: v }))}
          />
          */}
        </>
      )}

      {otherOptions.map((opt) => {
        const vals = visibleValues(opt);
        if (vals.length === 0) return null;
        return (
          <OptionGroup
            key={opt.id}
            title={opt.title ?? ""}
            values={vals}
            selected={selected[opt.id]}
            onSelect={(v) => setSelected((s) => ({ ...s, [opt.id]: v }))}
            variant="size"
            disabledValues={disabledByOption[opt.id]}
          />
        );
      })}

      {error && <p className="font-sans text-xs text-coral-700">{error}</p>}

      <div className="flex gap-2">
        <button
          onClick={handleAdd}
          disabled={loading || !inStock}
          className={`flex-1 rounded-full py-4 font-sans text-[12px] font-bold uppercase tracking-[0.14em] text-white transition-colors disabled:opacity-60 ${
            added ? "bg-emerald-600" : "bg-ink hover:bg-ink-soft"
          }`}
        >
          {!inStock ? "Sold Out" : added ? "✓ Added to Bag" : loading ? "Adding…" : "Add to Bag"}
        </button>
        <button
          onClick={() => toggleWishlist(product.id)}
          aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={wished}
          className={`flex h-12 w-14 items-center justify-center rounded-full border transition-colors ${
            wished
              ? "border-coral-500 bg-coral-500 text-white"
              : "border-ink bg-white text-ink hover:border-coral-500 hover:text-coral-500"
          }`}
        >
          {wished ? "♥" : "♡"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 border-y border-blush-100 py-4 font-sans text-[11px] font-semibold uppercase tracking-wider text-ink">
        {[
          { ico: "⌖", line1: "Free delivery", line2: freeShippingThreshold > 0 ? `${formatPrice(freeShippingThreshold, "MUR")}+` : "available" },
          { ico: "✦", line1: "Payment on", line2: "delivery" },
        ].map((t) => (
          <div key={t.line1} className="flex flex-col items-center gap-1.5 text-center">
            <span className="text-[18px] text-coral-500">{t.ico}</span>
            <span>{t.line1}</span>
            <span>{t.line2}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function OptionGroup({
  title,
  values,
  selected,
  onSelect,
  variant,
  rightLink,
  disabledValues,
}: {
  title: string;
  values: string[];
  selected: string | undefined;
  onSelect: (v: string) => void;
  variant: "color" | "size";
  rightLink?: { href: string; label: string };
  // Values whose every combination with the current sibling selections is
  // out of stock. Rendered as faded + struck-through so the shopper sees
  // "not available" without clicking.
  disabledValues?: Set<string>;
}) {
  const labelId = useId();
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  // If no value is selected yet, the first option in the group is the tab stop.
  const focusableIndex = selected ? Math.max(0, values.indexOf(selected)) : 0;
  const isDisabled = (v: string) => !!disabledValues?.has(v);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % values.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + values.length) % values.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = values.length - 1;
    onSelect(values[next]);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span id={labelId} className="font-sans text-[11px] font-bold uppercase tracking-[0.1em] text-ink">{title}</span>
        {rightLink && (
          <a href={rightLink.href} className="font-sans text-[11px] font-semibold text-coral-500">
            {rightLink.label}
          </a>
        )}
      </div>
      {variant === "color" ? (
        <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2.5">
          {values.map((v, i) => {
            const disabled = isDisabled(v);
            return (
              <button
                key={v}
                ref={(el) => { buttonsRef.current[i] = el; }}
                role="radio"
                aria-checked={selected === v}
                aria-disabled={disabled || undefined}
                aria-label={disabled ? `${v}, sold out` : v}
                title={disabled ? `${v}, sold out` : v}
                tabIndex={i === focusableIndex ? 0 : -1}
                onClick={() => onSelect(v)}
                onKeyDown={(e) => handleKeyDown(e, i)}
                className={`relative h-8 w-8 rounded-full border-2 border-white ${
                  selected === v ? "ring-2 ring-coral-500" : "ring-1 ring-blush-400"
                } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                style={{ background: colorNameToHex(v) }}
              >
                {disabled && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <span className="block h-[1.5px] w-[120%] rotate-45 bg-ink/70" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-6 gap-1.5">
          {values.map((v, i) => {
            const disabled = isDisabled(v);
            return (
              <button
                key={v}
                ref={(el) => { buttonsRef.current[i] = el; }}
                role="radio"
                aria-checked={selected === v}
                aria-disabled={disabled || undefined}
                aria-label={disabled ? `${v}, sold out` : undefined}
                tabIndex={i === focusableIndex ? 0 : -1}
                onClick={() => onSelect(v)}
                onKeyDown={(e) => handleKeyDown(e, i)}
                className={`min-h-11 rounded-md border py-2.5 font-sans text-[13px] font-semibold transition-colors ${
                  selected === v
                    ? "border-ink bg-ink text-white"
                    : disabled
                      ? "border-blush-100 bg-blush-100/40 text-ink-muted line-through cursor-not-allowed"
                      : "border-blush-400 bg-white text-ink hover:border-coral-500 hover:text-coral-500"
                }`}
              >
                {v}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function isVariantBuyable(variant: HttpTypes.StoreProductVariant): boolean {
  return !variant.manage_inventory || (variant.inventory_quantity ?? 0) > 0;
}

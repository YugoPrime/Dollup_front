// src/app/checkout/OrderSummary.tsx
"use client";

import Image from "next/image";
import { useState } from "react";
import { Tag } from "lucide-react";
import type { HttpTypes } from "@medusajs/types";
import { formatPrice } from "@/lib/format";
import { readLoyaltyRedeemMetadata } from "@/lib/loyalty-client";
import { qualifiesForFreeHomeDelivery, qualifiesForFreePostage } from "@/lib/checkout";
import { cartHasEssentialsBundle } from "@/lib/essentials-bundle";
import { getCartSdk } from "@/lib/cart-client";
import { useCart } from "@/components/cart/CartProvider";
import { cartTypeOf } from "@/lib/cart-type";
import { PreorderTerms } from "@/components/preorder/PreorderTerms";
import { AdventBagLine } from "@/components/advent/AdventBagLine";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { shippingDoorFree } from "@/lib/advent";
import { checkoutTotal } from "@/lib/advent-cart";
import { checkoutDiscountRows, sundaySavings } from "@/lib/website-sunday";
import { trioSavings } from "@/lib/babe-trio";
import { formatRs, looksLikeVoucherCode, readCartVoucher, settleVoucher } from "@/lib/gift-voucher";
import { applyVoucher, removeVoucher, voucherErrorMessage } from "@/lib/gift-voucher-client";

type Cart = HttpTypes.StoreCart;

type Props = {
  cart: Cart;
  /** Server render time, so the advent door matches on hydration. */
  initialNow: number;
  submitting: boolean;
  onSubmit: () => void;
  loyaltySlot?: React.ReactNode;
  selectedShippingOption?: HttpTypes.StoreCartShippingOption | null;
  /** Called when the user toggles the pre-order terms checkbox */
  onTermsChange?: (accepted: boolean) => void;
  /** When true, the Place Order button is additionally disabled until terms accepted */
  termsAccepted?: boolean;
};

type CartPromotion = NonNullable<Cart["promotions"]>[number];

function PromoCodeBox({ cart }: { cart: Cart }) {
  const { refreshCart } = useCart();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allPromotions = (cart.promotions ?? []) as CartPromotion[];
  // Auto-applied promotions (e.g. free shipping over Rs 1500) are managed by
  // Medusa server-side rules. They should never appear in the customer-facing
  // promo box — we don't want to surface "FREE" as if it were a coupon code.
  const promotions = allPromotions.filter((p) => !p.is_automatic);
  // Pre-orders are paid as a deposit then a balance: no vouchers there.
  const takesVouchers =
    cartTypeOf(cart as unknown as { metadata?: Record<string, unknown> | null }) !== "preorder";
  const voucher = takesVouchers
    ? readCartVoucher(cart.metadata as Record<string, unknown> | null | undefined)
    : null;

  async function setPromoCodes(codes: string[]) {
    const sdk = getCartSdk(
      cartTypeOf(cart as unknown as { metadata?: Record<string, unknown> | null }),
    );
    await sdk.store.cart.update(cart.id, {
      promo_codes: codes,
    });
    await refreshCart();
  }

  async function apply() {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (looksLikeVoucherCode(trimmed) && !takesVouchers) {
      setError("Gift vouchers can't be used on pre-orders.");
      return;
    }
    setBusy(true);
    setError(null);
    if (looksLikeVoucherCode(trimmed)) {
      try {
        await applyVoucher(cart.id, trimmed);
        await refreshCart();
        setCode("");
      } catch (err) {
        setError(voucherErrorMessage(err, "Couldn't add that voucher. Please try again."));
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const existing = promotions
        .map((p) => p.code)
        .filter((c): c is string => Boolean(c));
      if (existing.includes(trimmed)) {
        setError("That code is already applied.");
        return;
      }
      await setPromoCodes([...existing, trimmed]);
      setCode("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't apply that code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(promoCode: string) {
    setBusy(true);
    setError(null);
    try {
      const remaining = promotions
        .map((p) => p.code)
        .filter((c): c is string => Boolean(c) && c !== promoCode);
      await setPromoCodes(remaining);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't remove that code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function takeVoucherOff() {
    setBusy(true);
    setError(null);
    try {
      await removeVoucher(cart.id);
      await refreshCart();
    } catch (err) {
      setError(voucherErrorMessage(err, "Couldn't remove that voucher. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-5 border-b border-blush-100 pb-5">
      <label
        htmlFor="checkout-code"
        className="mb-2 flex items-center gap-1.5 font-sans text-[13px] font-semibold text-ink"
      >
        <Tag aria-hidden className="h-3.5 w-3.5 text-coral-500" />
        {takesVouchers ? "Promo code or gift voucher" : "Promo code"}
      </label>
      <div className="flex items-center gap-2">
        <input
          id="checkout-code"
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
          placeholder="Enter code"
          autoComplete="off"
          autoCapitalize="characters"
          className="min-w-0 flex-1 rounded-full border border-blush-300 px-4 py-2 font-sans text-[13px] text-ink outline-none focus:border-coral-500"
        />
        <button
          type="button"
          onClick={apply}
          disabled={busy || !code.trim()}
          className="shrink-0 rounded-full bg-coral-500 px-4 py-2 font-sans text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-coral-700 disabled:opacity-40"
        >
          {busy ? "..." : "Apply"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 font-sans text-[12px] text-coral-700">{error}</p>
      )}
      {voucher && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-champagne-200 bg-champagne-50 px-3 py-2">
          <span className="font-sans text-[13px] text-ink">
            <span className="font-semibold">Gift voucher</span> ending {voucher.last4}, {formatRs(voucher.balance_mur)} on it
          </span>
          <button
            type="button"
            onClick={takeVoucherOff}
            disabled={busy}
            aria-label={`Remove the gift voucher ending ${voucher.last4}`}
            className="font-sans text-[12px] text-coral-700 transition hover:text-coral-500 disabled:opacity-40"
          >
            Remove
          </button>
        </div>
      )}
      {promotions.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {promotions.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between rounded-md bg-blush-100/60 px-3 py-1.5"
            >
              <span className="font-sans text-[12px] font-semibold text-ink">
                {p.code}
              </span>
              <button
                type="button"
                onClick={() => p.code && remove(p.code)}
                disabled={busy}
                aria-label={`Remove ${p.code}`}
                className="font-sans text-[12px] text-coral-700 transition hover:text-coral-500 disabled:opacity-40"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The shipping figure the summary shows for the chosen option: Medusa's
 * shipping_total once the cart holds a method, otherwise the door / threshold
 * fallback. Checkout compares this at click time against the re-read cart.
 */
export function shownShipping(
  cart: HttpTypes.StoreCart,
  option: HttpTypes.StoreCartShippingOption | null | undefined,
  adventNow: number,
): number {
  const items = cart.items ?? [];
  const itemSubtotal = cart.item_total ?? cart.subtotal ?? 0;
  if ((cart.shipping_methods?.length ?? 0) > 0) return cart.shipping_total ?? 0;
  const doorFree =
    cartTypeOf(cart as unknown as { metadata?: Record<string, unknown> | null }) === "instock" &&
    shippingDoorFree(option?.name ?? "", adventNow);
  const free =
    doorFree ||
    cartHasEssentialsBundle(items) ||
    qualifiesForFreeHomeDelivery(option?.name ?? "", itemSubtotal) ||
    qualifiesForFreePostage(option?.name ?? "");
  return free ? 0 : (option?.amount ?? 0);
}

export function OrderSummary({
  cart,
  initialNow,
  submitting,
  onSubmit,
  loyaltySlot,
  selectedShippingOption,
  onTermsChange,
  termsAccepted = true,
}: Props) {
  const adventNow = useAdventNow(initialNow);
  const items = cart.items ?? [];
  const itemCount = items.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
  const currency = cart.currency_code ?? "MUR";
  const itemSubtotal = cart.item_total ?? cart.subtotal ?? 0;
  const cartHasShippingMethod = (cart.shipping_methods?.length ?? 0) > 0;
  const fallbackShipping = selectedShippingOption?.amount ?? 0;
  // Pre-order carts never get advent door messaging. The door only picks the
  // fallback used before a shipping method is on the cart; once there is one,
  // Medusa's shipping_total is what is shown.
  const doorFree =
    cartTypeOf(cart as unknown as { metadata?: Record<string, unknown> | null }) === "instock" &&
    shippingDoorFree(selectedShippingOption?.name ?? "", adventNow);
  const fallbackShippingFree =
    doorFree ||
    cartHasEssentialsBundle(items) ||
    qualifiesForFreeHomeDelivery(selectedShippingOption?.name ?? "", itemSubtotal) ||
    qualifiesForFreePostage(selectedShippingOption?.name ?? "");
  const shipping = cartHasShippingMethod
    ? (cart.shipping_total ?? 0)
    : fallbackShippingFree
      ? 0
      : fallbackShipping;
  const total = checkoutTotal(cart, shipping);
  const isPreorder =
    cartTypeOf(cart as unknown as { metadata?: Record<string, unknown> | null }) === "preorder";
  const voucher = isPreorder
    ? null
    : readCartVoucher(cart.metadata as Record<string, unknown> | null | undefined);
  const settled = settleVoucher(voucher, total);
  const redeemMeta = readLoyaltyRedeemMetadata(
    cart.metadata as Record<string, unknown> | null | undefined,
  );
  const mysteryBox = readMysteryBoxMetadata(
    cart.metadata as Record<string, unknown> | null | undefined,
  );
  // discount_total is the cart-level promotion discount (Medusa Promotion
  // module). Loyalty redemption uses metadata-driven adjustments and lands
  // here too, so subtract that out to avoid double-counting in the UI.
  //
  // The "Promo discount" line should only surface customer-applied codes.
  // When the only applied promo is auto (e.g. the Rs.1500+ free-shipping
  // rule), the entire discount is auto and already shown as "Shipping: Free"
  // — we hide the discount line completely to avoid the confusing
  // "Promo discount -Rs.150" display next to "Shipping: Free".
  //
  // When a manual code IS applied alongside an auto promo, we still subtract
  // the shipping-side discount so the displayed amount reflects only the
  // manual code's contribution.
  const hasManualPromo = ((cart.promotions ?? []) as CartPromotion[]).some(
    (p) => !p.is_automatic,
  );
  const shippingDiscount = Math.max(
    0,
    (cart.shipping_subtotal ?? 0) - (cart.shipping_total ?? 0),
  );
  // `itemSubtotal` above is item_total — already net of automatic offers — so
  // lines at full price (350 + 650 + 550) sat over "Subtotal Rs 1,190" with
  // nothing between. Show the listed sum, then what came off: Website Sunday,
  // automatic offers (bundles, gifts) and codes each keep their own row, and
  // rewards theirs (checkoutDiscountRows in website-sunday.ts).
  const listedSubtotal = items.reduce(
    (sum, item) => sum + (item.unit_price ?? 0) * item.quantity,
    0,
  );
  const {
    sunday: sundayDiscount,
    trio: trioDiscount,
    offers: offersDiscount,
    promo: promoDiscount,
  } = checkoutDiscountRows({
    listedSubtotal,
    itemSubtotal,
    discountTotal: cart.discount_total ?? 0,
    redeem: redeemMeta?.discount_mur ?? 0,
    shippingDiscount,
    hasManualPromo,
    sunday: sundaySavings(cart),
    trio: trioSavings(cart),
  });

  return (
    <aside className="order-first lg:sticky lg:top-24 lg:order-none lg:self-start">
      {loyaltySlot ? <div className="mb-4">{loyaltySlot}</div> : null}
      <div className="rounded-xl border border-blush-400 bg-white p-6">
        <h2 className="font-display text-lg font-semibold text-ink">
          Your order
        </h2>
        <p className="mb-4 font-sans text-xs text-ink-muted">
          {itemCount} {itemCount === 1 ? "item" : "items"} ready for checkout
        </p>

        <ul className="mb-5 space-y-4 border-b border-blush-100 pb-5">
          {items.map((item) => (
            <li key={item.id} className="flex gap-3">
              <div className="relative h-20 w-16 shrink-0">
                <div className="relative h-full w-full overflow-hidden rounded-md bg-blush-300">
                  {item.thumbnail ? (
                    <Image
                      src={item.thumbnail}
                      alt={item.product_title ?? ""}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  ) : null}
                </div>
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-ink px-1 font-sans text-[11px] font-semibold text-white">
                  {item.quantity}
                </span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="break-words font-display text-[13px] font-medium leading-snug text-ink">
                  {item.product_title}
                </span>
                <span className="font-sans text-[11px] text-ink-muted">
                  {item.variant_title}
                </span>
                <span className="mt-auto font-sans text-[13px] font-semibold text-ink">
                  {formatPrice(
                    (item.unit_price ?? 0) * item.quantity,
                    currency,
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <PromoCodeBox cart={cart} />

        <AdventBagLine initialNow={initialNow} compact />

        <dl className="space-y-1.5 font-sans text-sm">
          <div className="flex justify-between text-ink-soft">
            <dt>Subtotal</dt>
            <dd>{formatPrice(listedSubtotal, currency)}</dd>
          </div>
          {sundayDiscount > 0 && (
            <div className="flex justify-between text-coral-500">
              <dt>Website Sunday</dt>
              <dd>-{formatPrice(sundayDiscount, currency)}</dd>
            </div>
          )}
          {trioDiscount > 0 && (
            <div className="flex justify-between text-coral-500">
              <dt>Babe Trio</dt>
              <dd>-{formatPrice(trioDiscount, currency)}</dd>
            </div>
          )}
          {offersDiscount > 0 && (
            <div className="flex justify-between text-coral-500">
              <dt>Bundle &amp; offers</dt>
              <dd>-{formatPrice(offersDiscount, currency)}</dd>
            </div>
          )}
          {promoDiscount > 0 && (
            <div className="flex justify-between text-coral-500">
              <dt>Promo discount</dt>
              <dd>-{formatPrice(promoDiscount, currency)}</dd>
            </div>
          )}
          <div className="flex justify-between text-ink-soft">
            <dt>Shipping</dt>
            <dd>
              {cartHasShippingMethod || selectedShippingOption
                ? shipping === 0
                  ? "Free"
                  : formatPrice(shipping, currency)
                : "—"}
            </dd>
          </div>
          {mysteryBox ? (
            <div className="rounded-lg border border-coral-500/40 bg-coral-50 p-3 text-coral-700">
              <dt className="font-sans text-[11px] font-bold uppercase tracking-[0.14em]">
                Mystery Box
              </dt>
              <dd className="mt-1 font-sans text-[12px] text-ink">
                Box <strong>{mysteryBox.id}</strong> · size {mysteryBox.size} ·
                flat {formatPrice(mysteryBox.flat_price_mur, currency)}
              </dd>
            </div>
          ) : null}
          {redeemMeta ? (
            <div className="flex justify-between text-coral-500">
              <dt>Doll Rewards</dt>
              <dd>-Rs {redeemMeta.discount_mur.toLocaleString("en-MU")}</dd>
            </div>
          ) : null}
          <div className="mt-2 flex justify-between border-t border-blush-100 pt-3 font-display text-base font-semibold text-ink">
            <dt>Total</dt>
            <dd>{formatPrice(total, currency)}</dd>
          </div>
          {voucher ? (
            <>
              <div className="flex justify-between text-champagne-bronze-deep">
                <dt>Gift voucher</dt>
                <dd>-{formatPrice(settled.used, currency)}</dd>
              </div>
              <div className="flex justify-between border-t border-blush-100 pt-3 font-display text-base font-semibold text-ink">
                <dt>Left to pay</dt>
                <dd>{formatPrice(settled.due, currency)}</dd>
              </div>
              {settled.left > 0 ? (
                <p className="font-sans text-[12px] text-ink-muted">
                  {formatRs(settled.left)} stays on the voucher for next time.
                </p>
              ) : null}
            </>
          ) : null}
        </dl>

        {isPreorder && (
          <PreorderPaymentBreakdown
            itemSubtotal={itemSubtotal}
            shipping={shipping}
            currency={currency}
            selectedShippingOption={selectedShippingOption ?? null}
          />
        )}

        {isPreorder && onTermsChange && (
          <div className="mt-5">
            <PreorderTerms
              depositPercent={75}
              cartTotalMur={Math.round(total / 100)}
              onChange={onTermsChange}
            />
          </div>
        )}

        <button
          type="button"
          onClick={onSubmit}
          disabled={submitting || (isPreorder && !termsAccepted)}
          className="mt-5 hidden w-full items-center justify-center rounded-md bg-coral-500 px-4 py-3 font-sans text-sm font-semibold tracking-wide text-white transition-colors hover:bg-coral-700 disabled:opacity-60 lg:flex"
        >
          {submitting ? "Placing order…" : "Place Order"}
        </button>
      </div>
    </aside>
  );
}

/**
 * Pre-order payment split UI. Customer pays a 75% deposit on items now; the
 * 25% balance plus shipping is settled on arrival.
 *
 * For "postage" shipping methods (data.requires_prepayment_on_arrival=true),
 * we show an extra disclaimer: full balance must be paid by Juice BEFORE the
 * piece is shipped (because once it's in Mauritius Post's hands we have no
 * leverage to collect).
 */
function PreorderPaymentBreakdown({
  itemSubtotal,
  shipping,
  currency,
  selectedShippingOption,
}: {
  itemSubtotal: number;
  shipping: number;
  currency: string;
  selectedShippingOption: HttpTypes.StoreCartShippingOption | null;
}) {
  const deposit = Math.round(itemSubtotal * 0.75);
  const itemsBalance = itemSubtotal - deposit;
  const balanceOnArrival = itemsBalance + shipping;
  const optionData =
    (selectedShippingOption?.data as Record<string, unknown> | null | undefined) ??
    null;
  const requiresPrepayment = optionData?.requires_prepayment_on_arrival === true;

  return (
    <div className="mt-4 rounded-lg border border-sage-200 bg-sage-100/30 p-3">
      <p className="font-sans text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">
        Pre-order payment split
      </p>
      <dl className="mt-2 space-y-1 font-sans text-[13px]">
        <div className="flex justify-between text-ink">
          <dt className="font-semibold">Deposit today (75% of items)</dt>
          <dd className="font-semibold">{formatPrice(deposit, currency)}</dd>
        </div>
        <div className="flex justify-between text-ink-soft">
          <dt>Balance on arrival</dt>
          <dd>{formatPrice(balanceOnArrival, currency)}</dd>
        </div>
      </dl>
      {requiresPrepayment ? (
        <p className="mt-2 font-sans text-[11px] leading-snug text-ink-soft">
          <strong className="text-ink">Postage selected:</strong> once your
          piece arrives in Mauritius, we&apos;ll WhatsApp you Juice transfer
          details for the full balance (
          {formatPrice(balanceOnArrival, currency)}). We post the same day we
          receive payment.
        </p>
      ) : (
        <p className="mt-2 font-sans text-[11px] leading-snug text-ink-soft">
          Pay the balance ({formatPrice(balanceOnArrival, currency)}) on
          delivery or at pickup: cash or Juice.
        </p>
      )}
    </div>
  );
}

function readMysteryBoxMetadata(
  metadata: Record<string, unknown> | null | undefined,
): { id: string; size: string; flat_price_mur: number } | null {
  const raw = metadata?.mystery_box;
  if (!raw || typeof raw !== "object") return null;

  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id : "";
  const size = typeof record.size === "string" ? record.size : "";
  const flatPrice = Number(record.flat_price_mur);

  if (!id || !size || !Number.isFinite(flatPrice) || flatPrice <= 0) {
    return null;
  }

  return {
    id,
    size,
    flat_price_mur: Math.floor(flatPrice),
  };
}

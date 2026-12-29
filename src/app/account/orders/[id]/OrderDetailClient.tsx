"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { HttpTypes } from "@medusajs/types";
import { useCustomer } from "@/lib/auth-client";
import { clientSdk } from "@/lib/cart-client";
import { formatPrice } from "@/lib/format";
import { orderDue, orderVoucherMur } from "@/lib/gift-voucher";
import {
  buildTrackingUrl,
  deriveStatus,
  isPostageOrder,
  readTrackingCode,
} from "@/lib/track-order";

// Medusa v2 SDK fields syntax: `+field` includes computed fields normally
// omitted (totals), `*relation` expands a relation. Without the `+` prefix,
// the totals come back as 0 / partial values — that's the bug the previous
// version had where the detail page showed Subtotal Rs.150 / Total Rs.0
// while the cart actually totalled Rs.1,950. The /checkout/success page uses
// the same shape and renders correctly.
//
// `+item_total` (items only) and `+shipping_subtotal` (pre-promo shipping)
// are needed because Medusa's `+subtotal` means item_subtotal +
// shipping_subtotal which reads as "Rs.2,100" when items=1,950 and
// shipping=150. Customers expect "Subtotal" = items only.
const ORDER_FIELDS =
  "id,+display_id,status,payment_status,fulfillment_status,currency_code,created_at,email," +
  "+total,+item_total,+subtotal,+shipping_total,+shipping_subtotal,+tax_total,+discount_total," +
  "*items,*items.variant,*items.product," +
  "*shipping_address,*billing_address," +
  // delivery_method, tracking_number and shipped_at (Mauritius Post tracking).
  "+metadata,*fulfillments";

export function OrderDetailClient({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { status: authStatus, customer } = useCustomer();

  const [order, setOrder] = useState<HttpTypes.StoreOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authStatus === "ready" && !customer) {
      router.replace(
        `/login?redirect=${encodeURIComponent(`/account/orders/${orderId}`)}`,
      );
    }
  }, [authStatus, customer, router, orderId]);

  useEffect(() => {
    if (!customer) return;
    let cancelled = false;
    setLoading(true);
    clientSdk.store.order
      .retrieve(orderId, { fields: ORDER_FIELDS })
      .then((res) => {
        if (cancelled) return;
        setOrder(res.order ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Couldn't load this order.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orderId, customer]);

  if (authStatus === "loading" || !customer) {
    return (
      <div className="mx-auto max-w-[900px] px-4 py-12 md:px-8">
        <div className="h-6 w-40 animate-pulse rounded bg-blush-100" />
        <div className="mt-6 h-64 animate-pulse rounded-xl bg-blush-100" />
      </div>
    );
  }

  const trackingCode =
    order && isPostageOrder(order) ? readTrackingCode(order) : null;

  return (
    <div className="mx-auto max-w-[900px] px-4 py-8 md:px-8 md:py-12">
      <nav
        aria-label="Breadcrumb"
        className="mb-3 font-sans text-[10px] font-bold uppercase tracking-wider text-ink-muted"
      >
        <Link href="/" className="hover:text-coral-500">
          Home
        </Link>
        <span className="mx-1.5 text-blush-400">/</span>
        <Link href="/account" className="hover:text-coral-500">
          My Account
        </Link>
        <span className="mx-1.5 text-blush-400">/</span>
        <span>Order</span>
      </nav>

      {loading ? (
        <div className="space-y-3">
          <div className="h-10 w-60 animate-pulse rounded bg-blush-100" />
          <div className="h-48 animate-pulse rounded-xl bg-blush-100" />
        </div>
      ) : error || !order ? (
        <div className="rounded-xl border border-blush-300 bg-white p-8 text-center">
          <p className="font-display text-xl text-ink">Order not found</p>
          <p className="mt-2 font-sans text-sm text-ink-muted">
            {error ?? "We couldn't find this order on your account."}
          </p>
          <Link
            href="/account"
            className="mt-5 inline-block rounded-full bg-coral-500 px-5 py-2 font-sans text-[11px] font-bold uppercase tracking-wider text-white hover:bg-coral-700"
          >
            Back to account
          </Link>
        </div>
      ) : (
        <article>
          <header className="mb-6">
            <h1 className="font-display text-[32px] leading-none text-ink md:text-[40px]">
              Order{" "}
              <em className="not-italic text-coral-500">
                #{order.display_id ?? order.id.slice(-6)}
              </em>
            </h1>
            <p className="mt-2 font-sans text-[12px] text-ink-muted">
              Placed {formatDate(order.created_at)} ·{" "}
              {orderStatusLabel(order)}
            </p>
          </header>

          <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
            <section className="rounded-xl border border-blush-300 bg-white p-6">
              <h2 className="font-display text-xl text-ink">Items</h2>
              <ul className="mt-4 divide-y divide-blush-100">
                {(order.items ?? []).map((it) => (
                  <li key={it.id} className="flex gap-3 py-3">
                    {it.thumbnail && (
                      <Image
                        src={it.thumbnail}
                        alt={it.title ?? ""}
                        width={64}
                        height={80}
                        className="h-20 w-16 rounded-md object-cover"
                      />
                    )}
                    <div className="flex flex-1 flex-col">
                      <p className="font-sans text-sm font-semibold text-ink">
                        {it.product?.handle ? (
                          <Link
                            href={`/products/${it.product.handle}`}
                            className="hover:text-coral-500"
                          >
                            {it.title}
                          </Link>
                        ) : (
                          it.title
                        )}
                      </p>
                      {it.variant?.title && (
                        <p className="font-sans text-[12px] text-ink-muted">
                          {it.variant.title}
                        </p>
                      )}
                      <p className="mt-auto font-sans text-[12px] text-ink-muted">
                        Qty {it.quantity}
                      </p>
                    </div>
                    <p className="font-sans text-sm font-semibold text-ink">
                      {formatPrice(it.total ?? 0, order.currency_code)}
                    </p>
                  </li>
                ))}
              </ul>

              <dl className="mt-5 space-y-2 border-t border-blush-100 pt-4 font-sans text-sm">
                <Total label="Subtotal" value={order.item_total} cur={order.currency_code} />
                <ShippingRow
                  shippingTotal={order.shipping_total ?? 0}
                  cur={order.currency_code}
                />
                {(() => {
                  // Hide the "Discount" line when the only discount is the
                  // shipping promo (already shown as "Free"). Otherwise the
                  // customer sees "Free shipping AND -Rs.150 discount" which
                  // looks like a double benefit.
                  const shippingPromo = Math.max(
                    0,
                    (order.shipping_subtotal ?? 0) -
                      (order.shipping_total ?? 0),
                  );
                  const otherDiscount =
                    (order.discount_total ?? 0) - shippingPromo;
                  return otherDiscount > 0 ? (
                    <Total
                      label="Discount"
                      value={-otherDiscount}
                      cur={order.currency_code}
                    />
                  ) : null;
                })()}
                {(order.tax_total ?? 0) > 0 && (
                  <Total label="Tax" value={order.tax_total} cur={order.currency_code} />
                )}
                <div className="flex justify-between border-t border-blush-100 pt-3 text-base font-semibold text-ink">
                  <dt>Total</dt>
                  <dd>{formatPrice(order.total, order.currency_code)}</dd>
                </div>
                {orderVoucherMur(order.metadata) > 0 ? (
                  <>
                    <Total
                      label="Gift voucher"
                      value={-orderVoucherMur(order.metadata)}
                      cur={order.currency_code}
                    />
                    <Total
                      label="Left to pay after the voucher"
                      value={orderDue(order.total ?? 0, order.metadata)}
                      cur={order.currency_code}
                    />
                  </>
                ) : null}
              </dl>
            </section>

            <section className="space-y-4">
              {trackingCode ? (
                <div className="rounded-xl border border-blush-300 bg-white p-6">
                  <h2 className="font-display text-base text-ink">Tracking</h2>
                  <p className="mt-2 font-sans text-[13px] text-ink-soft">
                    Mauritius Post ·{" "}
                    <span className="font-semibold text-ink">{trackingCode}</span>
                  </p>
                  <a
                    href={buildTrackingUrl(trackingCode) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex min-h-11 items-center rounded-full bg-coral-500 px-5 font-sans text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-coral-700"
                  >
                    Track on Mauritius Post →
                  </a>
                  <p className="mt-2 font-sans text-[11px] text-ink-muted">
                    Allow up to 1 day for the tracking to update.
                  </p>
                </div>
              ) : null}
              {order.shipping_address && (
                <div className="rounded-xl border border-blush-300 bg-white p-6">
                  <h2 className="font-display text-base text-ink">
                    Shipping to
                  </h2>
                  <AddressBlock a={order.shipping_address} email={order.email} />
                </div>
              )}
              {order.billing_address && order.billing_address.id !== order.shipping_address?.id && (
                <div className="rounded-xl border border-blush-300 bg-white p-6">
                  <h2 className="font-display text-base text-ink">
                    Billing
                  </h2>
                  <AddressBlock a={order.billing_address} />
                </div>
              )}
            </section>
          </div>

          <div className="mt-8">
            <Link
              href="/account"
              className="font-sans text-[11px] font-bold uppercase tracking-wider text-coral-500 hover:text-coral-700"
            >
              ← Back to account
            </Link>
          </div>
        </article>
      )}
    </div>
  );
}

function Total({
  label,
  value,
  cur,
}: {
  label: string;
  value: number | null | undefined;
  cur: string;
}) {
  return (
    <div className="flex justify-between text-ink-muted">
      <dt>{label}</dt>
      <dd>{formatPrice(value ?? 0, cur)}</dd>
    </div>
  );
}

function ShippingRow({
  shippingTotal,
  cur,
}: {
  shippingTotal: number;
  cur: string;
}) {
  return (
    <div className="flex justify-between text-ink-muted">
      <dt>Shipping</dt>
      <dd>{shippingTotal === 0 ? "Free" : formatPrice(shippingTotal, cur)}</dd>
    </div>
  );
}

function AddressBlock({
  a,
  email,
}: {
  a: HttpTypes.StoreOrderAddress;
  email?: string | null;
}) {
  return (
    <div className="mt-3 font-sans text-sm text-ink">
      <p className="font-semibold">
        {a.first_name} {a.last_name}
      </p>
      <p className="text-ink-muted">
        {a.address_1}
        {a.address_2 ? `, ${a.address_2}` : ""}
      </p>
      <p className="text-ink-muted">
        {a.city}
        {a.province ? `, ${a.province}` : ""}
      </p>
      {a.phone && <p className="mt-1 text-[12px] text-ink-muted">{a.phone}</p>}
      {email && <p className="mt-1 text-[12px] text-ink-muted">{email}</p>}
    </div>
  );
}

function formatDate(iso: string | Date | undefined | null): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleDateString("en-MU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function orderStatusLabel(o: HttpTypes.StoreOrder): string {
  if (o.fulfillment_status === "delivered") return "Delivered";
  // deriveStatus also counts a postage order handed to Mauritius Post.
  if (o.fulfillment_status === "shipped" || deriveStatus(o) === "shipped") {
    return "Shipped";
  }
  return "Pending";
}

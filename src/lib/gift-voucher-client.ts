"use client";

// Browser calls for gift vouchers. The private page's read lives in
// gift-voucher-server.ts so the server SDK never lands in the browser bundle.

import { clientSdk } from "@/lib/cart-client";
import type { VoucherForm } from "@/lib/gift-voucher";

/** Asks for a voucher. It works once the team has seen the transfer. */
export async function requestVoucher(form: VoucherForm): Promise<{ token: string; reference: string }> {
  const { voucher } = await clientSdk.client.fetch<{ voucher: { token: string; reference: string } }>(
    "/store/gift-vouchers",
    {
      method: "POST",
      body: {
        amount_mur: form.amount,
        recipient_name: form.recipient_name,
        sender_name: form.sender_name,
        message: form.message,
        buyer_name: form.buyer_name,
        buyer_phone: form.buyer_phone,
        buyer_email: form.buyer_email,
      },
    },
  );
  return voucher;
}

/** Puts a voucher on the bag. Refresh the cart afterwards. */
export async function applyVoucher(cartId: string, code: string): Promise<void> {
  await clientSdk.client.fetch("/store/gift-vouchers/apply", {
    method: "POST",
    body: { cart_id: cartId, code },
  });
}

/** Takes the voucher off the bag. Refresh the cart afterwards. */
export async function removeVoucher(cartId: string): Promise<void> {
  await clientSdk.client.fetch("/store/gift-vouchers/remove", {
    method: "POST",
    body: { cart_id: cartId },
  });
}

/** The shop's own words when it answered, a connection hint when it didn't. */
export function voucherErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { status?: number } | null)?.status;
  if (!status && err instanceof TypeError) {
    return "We couldn't reach Doll Up. Check your connection and try again.";
  }
  if (status && status < 500 && err instanceof Error && err.message) return err.message;
  return fallback;
}

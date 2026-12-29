import "server-only";

import { sdk } from "@/lib/medusa";
import type { PublicVoucher } from "@/lib/gift-voucher";

/**
 * What a private voucher link may show, or null for an unknown link. Never
 * cached: it changes when the transfer is seen and each time it is used.
 * Other failures (backend down) throw, so the page shows the error screen
 * rather than "we can't find this voucher".
 */
export async function getVoucher(token: string): Promise<PublicVoucher | null> {
  try {
    const { voucher } = await sdk.client.fetch<{ voucher: PublicVoucher }>(
      `/store/gift-vouchers/${encodeURIComponent(token)}`,
      { method: "GET", cache: "no-store" },
    );
    return voucher;
  } catch (err) {
    if ((err as { status?: number } | null)?.status === 404) return null;
    throw err;
  }
}

import { after, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { PRODUCTS_CACHE_TAG, refreshCatalogCopies } from "@/lib/products";
import { checkRefreshAuth, refreshReasonForLog } from "@/lib/catalog-refresh-auth";

// The Medusa backend calls this right after an order (order.placed
// subscriber and the manual-order route), so the catalog copies drop the
// piece it took at once instead of within 5 minutes. Answers 202 straight
// away; the refresh (two catalog downloads, ~10 s) runs after the response.
export async function POST(request: Request) {
  const auth = checkRefreshAuth(
    request.headers.get("authorization"),
    process.env.STOREFRONT_REFRESH_SECRET,
  );
  if (auth === "disabled") return new NextResponse(null, { status: 404 });
  if (auth === "denied") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const since = Date.now();
  const reason = refreshReasonForLog(await request.json().catch(() => null));
  after(async () => {
    try {
      await refreshCatalogCopies(since);
      // Shop facets, nav categories with stock and the home rails are cached
      // from the list copy: expire them so they are rebuilt from the new one.
      revalidateTag(PRODUCTS_CACHE_TAG, { expire: 0 });
      console.info(
        `[catalog-refresh] copies refreshed in ${Date.now() - since} ms (${reason})`,
      );
    } catch (err) {
      console.error(
        `[catalog-refresh] refresh failed (${reason}): ${(err as Error).message}`,
      );
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}

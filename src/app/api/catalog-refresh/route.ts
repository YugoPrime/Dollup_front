import { after, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { PRODUCTS_CACHE_TAG, refreshCatalogCopies } from "@/lib/products";
import { checkRefreshAuth, refreshReasonForLog } from "@/lib/catalog-refresh-auth";

// The Medusa backend calls this right after an order (order.placed
// subscriber and the manual-order route), so the catalog copies drop the
// piece it took within seconds instead of within 5 minutes. Answers 202
// straight away; the refresh (5 s wait, then two catalog downloads one after
// the other, ~15 s; at most one a minute in a burst) runs after the response.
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
    const { failed } = await refreshCatalogCopies(since);
    // Shop facets, nav categories with stock and the home rails are cached
    // from the list copy: expire them so they are rebuilt from the new copy,
    // also when one download failed (the other copy did refresh).
    revalidateTag(PRODUCTS_CACHE_TAG, { expire: 0 });
    const took = `${Date.now() - since} ms`;
    if (failed.length > 0) {
      console.error(`[catalog-refresh] ${failed.join(" and ")} copy failed after ${took} (${reason})`);
    } else {
      console.info(`[catalog-refresh] copies refreshed in ${took} (${reason})`);
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}

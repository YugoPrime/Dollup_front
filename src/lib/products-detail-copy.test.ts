import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Product pages read their product from an in-memory copy of the catalog
// (refreshed every 5 minutes, and right after an order) instead of asking
// Medusa once a minute per product. This fake Medusa records every call so
// the tests can tell a page served from the copy from one that asked Medusa.
vi.mock("server-only", () => ({}));
// Pass-through: the 60 s per-product cache is Next's business; here every
// direct lookup must show up as a Medusa call.
vi.mock("next/cache", () => ({
  unstable_cache: <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => fn,
  revalidateTag: () => {},
}));

type FakeProduct = {
  id: string;
  handle: string;
  title: string;
  metadata: Record<string, unknown>;
  categories: { id: string; handle: string }[];
  tags: { id: string; value: string }[];
  variants: { id: string; manage_inventory: boolean; inventory_quantity: number }[];
};

type Query = { handle?: string; offset?: number; limit?: number; fields?: string };
type Call = { handle?: string; offset?: number; fields?: string };

const medusa = {
  products: [] as FakeProduct[],
  calls: [] as Call[],
  failBatches: false,
  // When set, catalog batches wait for it (a download "still running").
  batchGate: null as Promise<void> | null,
  batchesRunning: 0,
  maxBatchesRunning: 0,
};

vi.mock("./medusa", () => ({
  listStoreProducts: async (q: Query) => {
    medusa.calls.push({ handle: q.handle, offset: q.offset, fields: q.fields });
    // Answer from a snapshot of the data as it is now: a real request sees
    // the stock at the moment Medusa reads it.
    if (q.handle) {
      const hit = medusa.products.filter((p) => p.handle === q.handle).map(clone);
      return { products: hit.slice(0, 1), count: hit.length };
    }
    const offset = q.offset ?? 0;
    const page = medusa.products.slice(offset, offset + (q.limit ?? 100)).map(clone);
    const count = medusa.products.length;
    medusa.batchesRunning += 1;
    medusa.maxBatchesRunning = Math.max(medusa.maxBatchesRunning, medusa.batchesRunning);
    try {
      if (medusa.batchGate) await medusa.batchGate;
      await new Promise((r) => setTimeout(r, 0));
      if (medusa.failBatches) throw new Error("medusa down");
      return { products: page, count };
    } finally {
      medusa.batchesRunning -= 1;
    }
  },
  sdk: {},
  DEFAULT_REGION: "mu",
}));
vi.mock("./region", () => ({ getRegion: async () => ({ id: "reg_mu" }) }));

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function makeProducts(count: number): FakeProduct[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `prod_${i}`,
    handle: `is${i}`,
    title: `Dress ${i}`,
    metadata: {},
    categories: [{ id: "cat_dresses", handle: "dresses" }],
    tags: [],
    variants: [{ id: `var_${i}`, manage_inventory: true, inventory_quantity: 1 }],
  }));
}

const handleCalls = () => medusa.calls.filter((c) => c.handle);
const batchCalls = () => medusa.calls.filter((c) => !c.handle);
// Waits until no catalog batch is running and nothing new starts.
async function settle() {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
}

const T0 = Date.UTC(2026, 11, 20, 12, 0, 0);

describe("getProductByHandle reads the catalog copy", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __dubCatalogCopies?: unknown }).__dubCatalogCopies;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    medusa.products = makeProducts(250);
    medusa.calls = [];
    medusa.failBatches = false;
    medusa.batchGate = null;
    medusa.batchesRunning = 0;
    medusa.maxBatchesRunning = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks Medusa directly on the first view, and downloads the copy with the same fields", async () => {
    const { getProductByHandle } = await import("./products");

    const { product } = await getProductByHandle("is7");
    await settle();

    expect(product?.id).toBe("prod_7");
    expect(handleCalls()).toHaveLength(1);
    expect(batchCalls().map((c) => c.offset)).toEqual([0, 100, 200]);
    for (const batch of batchCalls()) expect(batch.fields).toBe(handleCalls()[0].fields);
  });

  it("serves product pages from the copy, with no Medusa call, once it is in", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();
    medusa.calls = [];

    vi.setSystemTime(T0 + 4 * 60_000);
    const results = await Promise.all(["is1", "is150", "is249"].map((h) => getProductByHandle(h)));
    await settle();

    expect(results.map((r) => r.product?.id)).toEqual(["prod_1", "prod_150", "prod_249"]);
    expect(medusa.calls).toEqual([]);
  });

  it("asks Medusa directly for a product published after the copy was made", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();
    medusa.calls = [];

    medusa.products.push({ ...makeProducts(1)[0], id: "prod_new", handle: "is9000" });
    const { product } = await getProductByHandle("is9000");

    expect(product?.id).toBe("prod_new");
    expect(handleCalls().map((c) => c.handle)).toEqual(["is9000"]);
  });

  it("does not use a copy older than 5 minutes: asks Medusa directly and downloads a new copy", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();
    medusa.products[1].variants[0].inventory_quantity = 0;
    medusa.calls = [];

    vi.setSystemTime(T0 + 5 * 60_000 + 1);
    const { product } = await getProductByHandle("is1");
    await settle();

    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
    expect(handleCalls().map((c) => c.handle)).toEqual(["is1"]);
    expect(batchCalls().map((c) => c.offset)).toEqual([0, 100, 200]);
  });

  it("downloads catalog batches one at a time", async () => {
    const { getProductByHandle, listProducts } = await import("./products");

    await Promise.all([getProductByHandle("is1"), listProducts({ limit: 24 })]);
    await settle();

    // Two copies (shop listings, product pages) may download side by side,
    // each one batch at a time: never more than 2 batches in Medusa at once.
    expect(batchCalls()).toHaveLength(6);
    expect(medusa.maxBatchesRunning).toBeLessThanOrEqual(2);
  });

  it("keeps product pages working through direct lookups while Medusa fails the download", async () => {
    const { getProductByHandle } = await import("./products");
    medusa.failBatches = true;

    const first = await getProductByHandle("is1");
    await settle();
    const second = await getProductByHandle("is2");
    await settle();

    expect([first.product?.id, second.product?.id]).toEqual(["prod_1", "prod_2"]);
    // One failed download, then a pause: the second view does not retry it.
    expect(batchCalls()).toHaveLength(1);
  });
});

describe("refreshCatalogCopies (after an order)", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __dubCatalogCopies?: unknown }).__dubCatalogCopies;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    medusa.products = makeProducts(250);
    medusa.calls = [];
    medusa.failBatches = false;
    medusa.batchGate = null;
    medusa.batchesRunning = 0;
    medusa.maxBatchesRunning = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a piece sold a minute ago as sold on its page, and drops it from the shop", async () => {
    const { getProductByHandle, listProducts, refreshCatalogCopies } = await import("./products");
    await getProductByHandle("is42");
    const before = await listProducts({ limit: 250 });
    await settle();
    expect(before.products.some((p) => p.id === "prod_42")).toBe(true);

    vi.setSystemTime(T0 + 60_000);
    medusa.products[42].variants[0].inventory_quantity = 0; // the order took the last one
    await refreshCatalogCopies(Date.now());

    const { product } = await getProductByHandle("is42");
    const after = await listProducts({ limit: 250 });
    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
    // Listings hide a product once every size is sold out.
    expect(after.products.some((p) => p.id === "prod_42")).toBe(false);
  });

  it("does not trust a download that was already running when the order came in", async () => {
    const { getProductByHandle, refreshCatalogCopies } = await import("./products");
    let openGate!: () => void;
    medusa.batchGate = new Promise<void>((r) => (openGate = r));

    // A routine refresh starts and reads the first batch before the order.
    await getProductByHandle("is42");
    vi.setSystemTime(T0 + 1_000);
    medusa.products[42].variants[0].inventory_quantity = 0;
    const refreshed = refreshCatalogCopies(Date.now());
    medusa.batchGate = null;
    openGate();
    await refreshed;

    const { product } = await getProductByHandle("is42");
    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
  });
});

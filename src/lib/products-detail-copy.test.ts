import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Product pages read their product from an in-memory copy of the catalog
// (refreshed every 4-5 minutes, and right after an order) instead of asking
// Medusa once a minute per product. This fake Medusa records every call so
// the tests can tell a page served from the copy from one that asked Medusa.
vi.mock("server-only", () => ({}));
// Pass-through: other catalog helpers still use unstable_cache; Next's cache
// itself is not under test here.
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
type Call = { handle?: string; offset?: number; fields?: string; kind?: "detail" | "list"; at: number };

const medusa = {
  products: [] as FakeProduct[],
  calls: [] as Call[],
  failBatches: false,
  failKinds: new Set<"detail" | "list">(),
  failHandles: false,
  // When set, catalog batches wait for it (a download "still running").
  batchGate: null as Promise<void> | null,
  batchesRunning: 0,
  maxBatchesRunning: 0,
};

function resetMedusa() {
  medusa.products = makeProducts(250);
  medusa.calls = [];
  medusa.failBatches = false;
  medusa.failKinds = new Set();
  medusa.failHandles = false;
  medusa.batchGate = null;
  medusa.batchesRunning = 0;
  medusa.maxBatchesRunning = 0;
}

vi.mock("./medusa", () => ({
  listStoreProducts: async (q: Query) => {
    const at = Date.now();
    // Answer from a snapshot of the data as it is now: a real request sees
    // the stock at the moment Medusa reads it.
    if (q.handle) {
      medusa.calls.push({ handle: q.handle, fields: q.fields, at });
      if (medusa.failHandles) throw new Error("medusa down");
      const hit = medusa.products.filter((p) => p.handle === q.handle).map(clone);
      return { products: hit.slice(0, 1), count: hit.length };
    }
    const kind = q.fields?.includes("description") ? "detail" : "list";
    medusa.calls.push({ offset: q.offset, fields: q.fields, kind, at });
    const offset = q.offset ?? 0;
    const page = medusa.products.slice(offset, offset + (q.limit ?? 100)).map(clone);
    const count = medusa.products.length;
    medusa.batchesRunning += 1;
    medusa.maxBatchesRunning = Math.max(medusa.maxBatchesRunning, medusa.batchesRunning);
    try {
      if (medusa.batchGate) await medusa.batchGate;
      await new Promise((r) => setTimeout(r, 0));
      if (medusa.failBatches || medusa.failKinds.has(kind)) throw new Error("medusa down");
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
const downloadsOf = (kind: "detail" | "list") =>
  batchCalls().filter((c) => c.kind === kind && c.offset === 0).length;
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
    resetMedusa();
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

    vi.setSystemTime(T0 + 3 * 60_000);
    const results = await Promise.all(["is1", "is150", "is249"].map((h) => getProductByHandle(h)));
    await settle();

    expect(results.map((r) => r.product?.id)).toEqual(["prod_1", "prod_150", "prod_249"]);
    expect(medusa.calls).toEqual([]);
  });

  it("gives every caller its own object, so no request can change the shared copy", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();

    const first = await getProductByHandle("is1");
    if (first.product) first.product.title = "changed by one request";
    const second = await getProductByHandle("is1");

    expect(second.product?.title).toBe("Dress 1");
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

  it("starts the next copy at 4 minutes and keeps serving the current one meanwhile", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();
    medusa.calls = [];

    vi.setSystemTime(T0 + 4 * 60_000 + 1_000);
    const { product } = await getProductByHandle("is1");
    await settle();

    expect(product?.id).toBe("prod_1");
    expect(handleCalls()).toEqual([]);
    expect(batchCalls().map((c) => c.offset)).toEqual([0, 100, 200]);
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

  it("reuses a direct answer for one minute, never longer", async () => {
    const { getProductByHandle } = await import("./products");
    medusa.failBatches = true; // no copy: every view needs a direct answer

    await getProductByHandle("is1");
    vi.setSystemTime(T0 + 30_000);
    await getProductByHandle("is1");
    expect(handleCalls()).toHaveLength(1);

    medusa.products[1].variants[0].inventory_quantity = 0;
    vi.setSystemTime(T0 + 61_000);
    const { product } = await getProductByHandle("is1");
    expect(handleCalls()).toHaveLength(2);
    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
  });

  it("shows the last direct answer instead of an error page while Medusa fails", async () => {
    const { getProductByHandle } = await import("./products");
    medusa.failBatches = true;
    await getProductByHandle("is1");

    medusa.failHandles = true;
    vi.setSystemTime(T0 + 2 * 60_000);
    const { product } = await getProductByHandle("is1");

    expect(product?.id).toBe("prod_1");
  });

  it("falls back to the old copy while Medusa fails after the copy expired", async () => {
    const { getProductByHandle } = await import("./products");
    await getProductByHandle("is1");
    await settle();

    medusa.failBatches = true;
    medusa.failHandles = true;
    vi.setSystemTime(T0 + 6 * 60_000);
    const { product } = await getProductByHandle("is150");

    expect(product?.id).toBe("prod_150");
  });
});

describe("refreshCatalogCopies (after an order)", () => {
  // Settling and the one-a-minute rule wait on timers: the test moves them on.
  async function run<T>(promise: Promise<T>): Promise<T> {
    let done = false;
    promise.then(
      () => (done = true),
      () => (done = true),
    );
    while (!done) await vi.advanceTimersByTimeAsync(1_000);
    return promise;
  }

  async function loadCopies() {
    const { getProductByHandle, listProducts } = await import("./products");
    await run(Promise.all([getProductByHandle("is42"), listProducts({ limit: 250 })]));
    await vi.advanceTimersByTimeAsync(1_000);
  }

  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __dubCatalogCopies?: unknown }).__dubCatalogCopies;
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(T0);
    resetMedusa();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a piece sold a minute ago as sold on its page, and drops it from the shop", async () => {
    const { getProductByHandle, listProducts, refreshCatalogCopies } = await import("./products");
    await loadCopies();
    const before = await listProducts({ limit: 250 });
    expect(before.products.some((p) => p.id === "prod_42")).toBe(true);

    vi.setSystemTime(T0 + 60_000);
    medusa.products[42].variants[0].inventory_quantity = 0; // the order took the last one
    const outcome = await run(refreshCatalogCopies(Date.now()));

    const { product } = await getProductByHandle("is42");
    const after = await listProducts({ limit: 250 });
    expect(outcome.failed).toEqual([]);
    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
    // Listings hide a product once every size is sold out.
    expect(after.products.some((p) => p.id === "prod_42")).toBe(false);
  });

  it("reads Medusa no sooner than 5 s after the order, one copy after the other", async () => {
    const { refreshCatalogCopies } = await import("./products");
    await loadCopies();
    vi.setSystemTime(T0 + 2 * 60_000);
    medusa.calls = [];
    medusa.maxBatchesRunning = 0;

    const orderAt = Date.now();
    await run(refreshCatalogCopies(orderAt));

    const calls = batchCalls();
    expect(calls).toHaveLength(6);
    for (const call of calls) expect(call.at).toBeGreaterThanOrEqual(orderAt + 5_000);
    expect(calls.map((c) => c.kind)).toEqual(["detail", "detail", "detail", "list", "list", "list"]);
    expect(medusa.maxBatchesRunning).toBe(1);
  });

  it("does not trust a download that was already running when the order came in", async () => {
    const { getProductByHandle, refreshCatalogCopies } = await import("./products");
    let openGate!: () => void;
    medusa.batchGate = new Promise<void>((r) => (openGate = r));

    // A routine download starts and reads the first batch before the order.
    await getProductByHandle("is42");
    vi.setSystemTime(T0 + 1_000);
    medusa.products[42].variants[0].inventory_quantity = 0;
    const refreshed = refreshCatalogCopies(Date.now());
    medusa.batchGate = null;
    openGate();
    await run(refreshed);

    const { product } = await getProductByHandle("is42");
    expect(product?.variants?.[0]).toMatchObject({ inventory_quantity: 0 });
  });

  it("serves a burst of orders with at most one download a minute per copy", async () => {
    const { refreshCatalogCopies } = await import("./products");
    await loadCopies();
    vi.setSystemTime(T0 + 2 * 60_000);
    medusa.calls = [];

    const first = refreshCatalogCopies(Date.now());
    await vi.advanceTimersByTimeAsync(10_000);
    const second = refreshCatalogCopies(Date.now());
    await vi.advanceTimersByTimeAsync(10_000);
    const third = refreshCatalogCopies(Date.now());
    await run(Promise.all([first, second, third]));

    expect(downloadsOf("detail")).toBe(2);
    expect(downloadsOf("list")).toBe(2);
  });

  it("refreshes the shop copy even when the product-page copy fails, and says which failed", async () => {
    const { listProducts, refreshCatalogCopies } = await import("./products");
    await loadCopies();
    vi.setSystemTime(T0 + 2 * 60_000);
    medusa.products[42].variants[0].inventory_quantity = 0;
    medusa.failKinds.add("detail");

    const outcome = await run(refreshCatalogCopies(Date.now()));
    const after = await listProducts({ limit: 250 });

    expect(outcome.failed).toEqual(["detail"]);
    expect(after.products.some((p) => p.id === "prod_42")).toBe(false);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// getRegion is called from inside other unstable_cache functions (product
// lookups, facets, home rails). Next skips the cache of an unstable_cache
// nested in another one, so the pass-through below is what those callers got:
// one Medusa region call per lookup (~1,000 an hour on 2026-12-20).
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  unstable_cache: <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => fn,
}));

const medusa = { regionCalls: 0 };
vi.mock("./medusa", () => ({
  sdk: {
    store: {
      region: {
        list: async () => {
          medusa.regionCalls += 1;
          return {
            regions: [
              { id: "reg_eu", countries: [{ iso_2: "fr" }] },
              { id: "reg_mu", countries: [{ iso_2: "mu" }] },
            ],
          };
        },
      },
    },
  },
  DEFAULT_REGION: "mu",
}));

const T0 = Date.UTC(2026, 11, 20, 12, 0, 0);
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("getRegion", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __dubRegionCopy?: unknown }).__dubRegionCopy;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    medusa.regionCalls = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks Medusa once for many lookups within the hour", async () => {
    const { getRegion } = await import("./region");

    const ids = [];
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(T0 + i * 20 * 60_000);
      ids.push((await getRegion()).id);
    }

    expect(ids).toEqual(["reg_mu", "reg_mu", "reg_mu"]);
    expect(medusa.regionCalls).toBe(1);
  });

  it("after an hour answers at once and refreshes the region once in the background", async () => {
    const { getRegion } = await import("./region");
    await getRegion();

    vi.setSystemTime(T0 + 60 * 60_000 + 1);
    expect((await getRegion()).id).toBe("reg_mu");
    expect((await getRegion()).id).toBe("reg_mu");
    await flush();

    expect(medusa.regionCalls).toBe(2);
  });
});

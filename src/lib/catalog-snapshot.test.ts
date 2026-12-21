import { describe, expect, it } from "vitest";
import {
  createSnapshotState,
  downloadAllPages,
  readFresh,
  readStaleWhileRefresh,
  refreshSnapshot,
  trimSnapshots,
} from "./catalog-snapshot";

// A download whose end the test controls, so "while a download is running"
// is a real state and not a race.
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

// A clock the test owns. sleep(ms) first lets everything already scheduled
// run (other callers arrive "while it waits"), then moves the clock on.
function fakeTime(start: number) {
  const time = { now: start, waits: [] as number[] };
  const clock = () => time.now;
  const sleep = (ms: number) => {
    time.waits.push(ms);
    const until = time.now + ms;
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        time.now = Math.max(time.now, until);
        resolve();
      }, 0),
    );
  };
  return { time, clock, sleep };
}

describe("downloadAllPages", () => {
  it("asks for one batch at a time, never two at once", async () => {
    let running = 0;
    let maxRunning = 0;
    const offsets: number[] = [];
    const catalog = Array.from({ length: 250 }, (_, i) => `p${i}`);
    const fetchPage = async (offset: number, limit: number) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      offsets.push(offset);
      await flush();
      running -= 1;
      return { products: catalog.slice(offset, offset + limit), count: catalog.length };
    };

    const all = await downloadAllPages(fetchPage, { batchSize: 100, maxBatches: 12 });

    expect(maxRunning).toBe(1);
    expect(offsets).toEqual([0, 100, 200]);
    expect(all).toEqual(catalog);
  });

  it("stops at maxBatches", async () => {
    const offsets: number[] = [];
    const fetchPage = async (offset: number, limit: number) => {
      offsets.push(offset);
      return { products: Array.from({ length: limit }, (_, i) => offset + i), count: 1500 };
    };

    const all = await downloadAllPages(fetchPage, { batchSize: 100, maxBatches: 12 });

    expect(offsets).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100]);
    expect(all).toHaveLength(1200);
  });

  it("makes one call when the first batch holds the whole catalog", async () => {
    let calls = 0;
    const fetchPage = async () => {
      calls += 1;
      return { products: ["a", "b"], count: 2 };
    };

    expect(await downloadAllPages(fetchPage, { batchSize: 100, maxBatches: 12 })).toEqual(["a", "b"]);
    expect(calls).toBe(1);
  });

  it("stops after a short batch (the catalog shrank during the download)", async () => {
    const offsets: number[] = [];
    const fetchPage = async (offset: number) => {
      offsets.push(offset);
      if (offset === 0) return { products: Array.from({ length: 100 }, (_, i) => i), count: 300 };
      return { products: [100, 101], count: 102 };
    };

    const all = await downloadAllPages(fetchPage, { batchSize: 100, maxBatches: 12 });

    expect(offsets).toEqual([0, 100]);
    expect(all).toHaveLength(102);
  });

  it("fails as a whole when one batch fails, so no half catalog is kept", async () => {
    const fetchPage = async (offset: number) => {
      if (offset === 100) throw new Error("medusa timeout");
      return { products: Array.from({ length: 100 }, (_, i) => offset + i), count: 300 };
    };

    await expect(downloadAllPages(fetchPage, { batchSize: 100, maxBatches: 12 })).rejects.toThrow(
      "medusa timeout",
    );
  });
});

describe("refreshSnapshot", () => {
  it("shares one download between callers that ask while it runs", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const gate = deferred<string>();
    const load = () => {
      loads += 1;
      return gate.promise;
    };

    const a = refreshSnapshot(state, "reg", load);
    const b = refreshSnapshot(state, "reg", load);
    gate.resolve("catalog-1");

    expect((await a).value).toBe("catalog-1");
    expect((await b).value).toBe("catalog-1");
    expect(loads).toBe(1);
  });

  it("does not hand an order refresh a download that began before the order", async () => {
    const state = createSnapshotState<string>();
    let now = 1_000;
    const clock = () => now;
    const gates = [deferred<string>(), deferred<string>()];
    let loads = 0;
    const load = () => gates[loads++].promise;

    // A routine refresh is already downloading when the order comes in.
    const routine = refreshSnapshot(state, "reg", load, { clock });
    now = 2_000;
    const afterOrder = refreshSnapshot(state, "reg", load, { clock, notBefore: 2_000 });

    gates[0].resolve("before the order");
    expect((await routine).value).toBe("before the order");
    await flush();
    expect(loads).toBe(2);

    gates[1].resolve("after the order");
    const snapshot = await afterOrder;
    expect(snapshot.value).toBe("after the order");
    expect(snapshot.startedAt).toBe(2_000);
    expect(state.snapshots.get("reg")?.value).toBe("after the order");
  });

  it("runs a single extra download for several orders that arrive during one download", async () => {
    const state = createSnapshotState<string>();
    let now = 1_000;
    const clock = () => now;
    const gates = [deferred<string>(), deferred<string>(), deferred<string>()];
    let loads = 0;
    const load = () => gates[loads++].promise;

    refreshSnapshot(state, "reg", load, { clock });
    now = 2_000;
    const order1 = refreshSnapshot(state, "reg", load, { clock, notBefore: 2_000 });
    now = 2_500;
    const order2 = refreshSnapshot(state, "reg", load, { clock, notBefore: 2_500 });

    gates[0].resolve("old");
    await flush();
    gates[1].resolve("new");

    expect((await order1).value).toBe("new");
    expect((await order2).value).toBe("new");
    expect(loads).toBe(2);
  });

  it("waits until notBefore when that is still ahead (Medusa's own cache needs a moment after an order)", async () => {
    const state = createSnapshotState<string>();
    const { time, clock, sleep } = fakeTime(10_000);
    let readAt = -1;
    const load = async () => {
      readAt = time.now;
      return "after the order";
    };

    const snapshot = await refreshSnapshot(state, "reg", load, { clock, sleep, notBefore: 15_000 });

    expect(time.waits).toEqual([5_000]);
    expect(readAt).toBe(15_000);
    expect(snapshot.startedAt).toBe(15_000);
  });

  it("starts an order download no sooner than minGapMs after the previous download began", async () => {
    const state = createSnapshotState<string>();
    const { time, clock, sleep } = fakeTime(0);
    await refreshSnapshot(state, "reg", async () => "routine", { clock });

    time.now = 20_000;
    const snapshot = await refreshSnapshot(state, "reg", async () => "order", {
      clock,
      sleep,
      notBefore: 25_000,
      minGapMs: 60_000,
    });

    expect(snapshot.value).toBe("order");
    expect(snapshot.startedAt).toBe(60_000);
  });

  it("serves a burst of orders with one download a minute, each started after the orders it covers", async () => {
    const state = createSnapshotState<string>();
    const { time, clock, sleep } = fakeTime(0);
    const starts: number[] = [];
    const load = async () => {
      starts.push(time.now);
      return `copy@${time.now}`;
    };
    // Each order needs a download that starts 5 s after it; at most one a minute.
    const order = (at: number) => {
      time.now = Math.max(time.now, at);
      return refreshSnapshot(state, "reg", load, {
        clock,
        sleep,
        notBefore: at + 5_000,
        minGapMs: 60_000,
      });
    };

    const first = await order(0);
    // Two more orders while the next download waits for its turn.
    const second = order(10_000);
    const third = order(20_000);
    const [a, b] = await Promise.all([second, third]);

    expect(first.startedAt).toBe(5_000);
    expect(starts).toEqual([5_000, 65_000]);
    expect(a.startedAt).toBe(65_000);
    expect(b.startedAt).toBe(65_000);
  });

  it("gives an order that comes just before a planned download one of its own, a minute later", async () => {
    const state = createSnapshotState<string>();
    const { time, clock, sleep } = fakeTime(0);
    const starts: number[] = [];
    const load = async () => {
      starts.push(time.now);
      return `copy@${time.now}`;
    };
    await refreshSnapshot(state, "reg", load, { clock }); // routine download at 0

    time.now = 10_000;
    const early = refreshSnapshot(state, "reg", load, { clock, sleep, notBefore: 15_000, minGapMs: 60_000 });
    time.now = 58_000; // 2 s before the planned start: too close to read its stock yet
    const late = refreshSnapshot(state, "reg", load, { clock, sleep, notBefore: 63_000, minGapMs: 60_000 });

    expect((await early).startedAt).toBe(60_000);
    expect((await late).startedAt).toBe(120_000);
    expect(starts).toEqual([0, 60_000, 120_000]);
  });

  it("keeps the previous copy when a download fails", async () => {
    const state = createSnapshotState<string>();
    await refreshSnapshot(state, "reg", async () => "good copy");

    await expect(
      refreshSnapshot(state, "reg", async () => {
        throw new Error("medusa down");
      }),
    ).rejects.toThrow("medusa down");

    expect(state.snapshots.get("reg")?.value).toBe("good copy");
  });
});

describe("readFresh (product pages)", () => {
  const opts = (now: number) => ({ maxAgeMs: 300_000, retryAfterMs: 30_000, clock: () => now });

  it("returns the copy while it is at most 5 minutes old, without downloading", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const load = async () => {
      loads += 1;
      return "copy";
    };
    await refreshSnapshot(state, "reg", load, { clock: () => 0 });

    expect(readFresh(state, "reg", load, opts(300_000))).toBe("copy");
    await flush();
    expect(loads).toBe(1);
  });

  it("refuses a copy older than 5 minutes and starts one new download", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const gate = deferred<string>();
    await refreshSnapshot(state, "reg", async () => "old copy", { clock: () => 0 });
    const load = () => {
      loads += 1;
      return gate.promise;
    };

    expect(readFresh(state, "reg", load, opts(300_001))).toBeUndefined();
    expect(readFresh(state, "reg", load, opts(300_002))).toBeUndefined();
    await flush();
    expect(loads).toBe(1);

    gate.resolve("new copy");
    await flush();
    expect(readFresh(state, "reg", load, opts(300_003))).toBe("new copy");
  });

  it("starts the next download at 4 minutes while still serving the copy until 5", async () => {
    const state = createSnapshotState<string>();
    const gate = deferred<string>();
    let loads = 0;
    await refreshSnapshot(state, "reg", async () => "copy", { clock: () => 0 });
    const load = () => {
      loads += 1;
      return gate.promise;
    };
    const ahead = (now: number) => ({ ...opts(now), refreshAfterMs: 240_000 });

    expect(readFresh(state, "reg", load, ahead(239_000))).toBe("copy");
    await flush();
    expect(loads).toBe(0);

    expect(readFresh(state, "reg", load, ahead(241_000))).toBe("copy");
    await flush();
    expect(loads).toBe(1);

    gate.resolve("next copy");
    await flush();
    expect(readFresh(state, "reg", load, ahead(299_000))).toBe("next copy");
  });

  it("returns nothing and starts the first download when there is no copy yet", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const load = async () => {
      loads += 1;
      return "copy";
    };

    expect(readFresh(state, "reg", load, opts(0))).toBeUndefined();
    await flush();
    expect(loads).toBe(1);
    expect(readFresh(state, "reg", load, opts(1))).toBe("copy");
  });

  it("waits 30 seconds after a failed download before trying again", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const failing = async (): Promise<string> => {
      loads += 1;
      throw new Error("medusa down");
    };

    readFresh(state, "reg", failing, opts(0));
    await flush();
    expect(loads).toBe(1);

    readFresh(state, "reg", failing, opts(29_000));
    await flush();
    expect(loads).toBe(1);

    readFresh(state, "reg", failing, opts(31_000));
    await flush();
    expect(loads).toBe(2);
  });
});

describe("trimSnapshots (direct product lookups)", () => {
  async function stateWithKeys(count: number) {
    const state = createSnapshotState<string>();
    for (let i = 0; i < count; i++) {
      await refreshSnapshot(state, `k${i}`, async () => `v${i}`, { clock: () => i * 1_000 });
    }
    return state;
  }

  it("leaves the cache alone while it holds at most maxEntries", async () => {
    const state = await stateWithKeys(3);
    trimSnapshots(state, { maxEntries: 3, maxAgeMs: 1, now: 1_000_000 });
    expect([...state.snapshots.keys()]).toEqual(["k0", "k1", "k2"]);
  });

  it("drops answers past maxAgeMs once there are too many", async () => {
    const state = await stateWithKeys(5); // started at 0, 1, 2, 3 and 4 s
    trimSnapshots(state, { maxEntries: 3, maxAgeMs: 2_000, now: 4_500 });
    expect([...state.snapshots.keys()]).toEqual(["k3", "k4"]);
  });

  it("then drops the oldest, when even the fresh ones are too many", async () => {
    const state = await stateWithKeys(5);
    trimSnapshots(state, { maxEntries: 3, maxAgeMs: 60_000, now: 4_500 });
    expect([...state.snapshots.keys()]).toEqual(["k2", "k3", "k4"]);
  });
});

describe("readStaleWhileRefresh (shop listings, region)", () => {
  const opts = (now: number) => ({ maxAgeMs: 300_000, retryAfterMs: 30_000, clock: () => now });

  it("waits for the first download when there is no copy", async () => {
    const state = createSnapshotState<string>();
    expect(await readStaleWhileRefresh(state, "reg", async () => "first", opts(0))).toBe("first");
  });

  it("answers at once with an old copy and refreshes it in the background", async () => {
    const state = createSnapshotState<string>();
    await refreshSnapshot(state, "reg", async () => "old", { clock: () => 0 });
    const gate = deferred<string>();
    let loads = 0;
    const load = () => {
      loads += 1;
      return gate.promise;
    };

    expect(await readStaleWhileRefresh(state, "reg", load, opts(300_001))).toBe("old");
    expect(loads).toBe(1);

    gate.resolve("new");
    await flush();
    expect(await readStaleWhileRefresh(state, "reg", load, opts(300_002))).toBe("new");
    expect(loads).toBe(1);
  });

  it("does not download again while the copy is less than 5 minutes old", async () => {
    const state = createSnapshotState<string>();
    let loads = 0;
    const load = async () => {
      loads += 1;
      return "copy";
    };
    await readStaleWhileRefresh(state, "reg", load, opts(0));
    await readStaleWhileRefresh(state, "reg", load, opts(299_999));
    await flush();
    expect(loads).toBe(1);
  });
});

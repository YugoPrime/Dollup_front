// In-memory copies of Medusa data (the product catalog, the region), shared
// by every request of the long-running `next start` process. No Next or
// Medusa imports: products.ts and region.ts wire these helpers to the SDK.
//
// A copy is stamped with the time its download STARTED, so "at most 5 minutes
// old" holds for every batch in it.

export type Snapshot<T> = { value: T; startedAt: number };

export type SnapshotState<T> = {
  snapshots: Map<string, Snapshot<T>>;
  // The download running for a key, if any. At most one per key.
  running: Map<string, { promise: Promise<Snapshot<T>>; startedAt: number }>;
  // One more download, waiting for the running one to finish, for callers
  // that need a download started after a given time (an order came in).
  queued: Map<string, Promise<Snapshot<T>>>;
  failedAt: Map<string, number>;
};

export type Clock = () => number;

export function createSnapshotState<T>(): SnapshotState<T> {
  return { snapshots: new Map(), running: new Map(), queued: new Map(), failedAt: new Map() };
}

/**
 * Downloads a fresh copy for `key`, sharing the download already running when
 * there is one. With `notBefore`, the copy returned comes from a download that
 * started at or after that time: a download that began earlier may predate the
 * change (an order), so one more download runs after it. Callers asking while
 * that one waits share it.
 *
 * A failed download leaves the previous copy in place.
 */
export function refreshSnapshot<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  options: { clock?: Clock; notBefore?: number } = {},
): Promise<Snapshot<T>> {
  const clock = options.clock ?? Date.now;
  const notBefore = options.notBefore ?? Number.NEGATIVE_INFINITY;
  const running = state.running.get(key);
  if (!running) return startDownload(state, key, load, clock);
  if (running.startedAt >= notBefore) return running.promise;

  const queued = state.queued.get(key);
  if (queued) return queued;
  const next = running.promise
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      state.queued.delete(key);
      return startDownload(state, key, load, clock);
    });
  state.queued.set(key, next);
  return next;
}

function startDownload<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  clock: Clock,
): Promise<Snapshot<T>> {
  const startedAt = clock();
  const promise: Promise<Snapshot<T>> = Promise.resolve()
    .then(load)
    .then(
      (value) => {
        const snapshot = { value, startedAt };
        state.snapshots.set(key, snapshot);
        state.failedAt.delete(key);
        return snapshot;
      },
      (err: unknown) => {
        state.failedAt.set(key, clock());
        throw err;
      },
    )
    .finally(() => {
      if (state.running.get(key)?.promise === promise) state.running.delete(key);
    });
  state.running.set(key, { promise, startedAt });
  return promise;
}

export type ReadOptions = {
  // A copy older than this is refreshed (and refused by readFresh).
  maxAgeMs: number;
  // After a failed download, background refreshes pause this long, so a
  // struggling Medusa is not asked again on every page view.
  retryAfterMs: number;
  clock?: Clock;
};

// Background refresh: failures are recorded in state.failedAt and the caller
// keeps whatever it already has, so the rejection is deliberately dropped.
function refreshInBackground<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  now: number,
  options: ReadOptions,
): void {
  if (state.running.has(key)) return;
  const failedAt = state.failedAt.get(key);
  if (failedAt !== undefined && now - failedAt < options.retryAfterMs) return;
  refreshSnapshot(state, key, load, { clock: options.clock }).catch(() => {});
}

/**
 * The copy for `key` when its download started at most `maxAgeMs` ago,
 * otherwise undefined (the caller then asks Medusa directly). A missing or old
 * copy starts one background download; this call never waits for it.
 */
export function readFresh<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  options: ReadOptions,
): T | undefined {
  const now = (options.clock ?? Date.now)();
  const snapshot = state.snapshots.get(key);
  if (snapshot && now - snapshot.startedAt <= options.maxAgeMs) return snapshot.value;
  refreshInBackground(state, key, load, now, options);
  return undefined;
}

/**
 * Any existing copy, at once; one older than `maxAgeMs` is refreshed in the
 * background for the next caller. With no copy yet, waits for the first
 * download (and throws if it fails).
 */
export async function readStaleWhileRefresh<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  options: ReadOptions,
): Promise<T> {
  const now = (options.clock ?? Date.now)();
  const snapshot = state.snapshots.get(key);
  if (snapshot) {
    if (now - snapshot.startedAt > options.maxAgeMs) {
      refreshInBackground(state, key, load, now, options);
    }
    return snapshot.value;
  }
  return (await refreshSnapshot(state, key, load, { clock: options.clock })).value;
}

/**
 * Pages through a Medusa list one batch at a time. Fired all at once, the
 * batches took ~4.4 s each instead of ~0.75 s, and the biggest Medusa CPU
 * burst of the day (119% for 7 s) came with one such download (measured
 * 2026-12-20). One at a time, the whole download takes about as long.
 */
export async function downloadAllPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<{ products: T[]; count?: number | null }>,
  options: { batchSize: number; maxBatches: number },
): Promise<T[]> {
  const { batchSize, maxBatches } = options;
  const first = await fetchPage(0, batchSize);
  const all = [...first.products];
  const total = typeof first.count === "number" ? first.count : first.products.length;
  const batches = Math.min(Math.ceil(total / batchSize), maxBatches);
  let lastSize = first.products.length;
  for (let i = 1; i < batches && lastSize >= batchSize; i++) {
    const page = await fetchPage(i * batchSize, batchSize);
    all.push(...page.products);
    lastSize = page.products.length;
  }
  return all;
}

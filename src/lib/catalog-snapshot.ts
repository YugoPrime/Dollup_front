// In-memory copies of Medusa data (the product catalog, the region, single
// product lookups), shared by every request of the long-running `next start`
// process. No Next or Medusa imports: products.ts and region.ts wire these
// helpers to the SDK.
//
// A copy is stamped with the time its download STARTED, so "at most 5 minutes
// old" holds for every batch in it.

export type Snapshot<T> = { value: T; startedAt: number };

type Download<T> = { promise: Promise<Snapshot<T>>; startedAt: number };

export type SnapshotState<T> = {
  snapshots: Map<string, Snapshot<T>>;
  // The download running for a key, if any. At most one per key.
  running: Map<string, Download<T>>;
  // A download planned to start later: after the running one, or after a
  // wait. Its startedAt is the earliest time it starts reading.
  queued: Map<string, Download<T>>;
  lastStartedAt: Map<string, number>;
  failedAt: Map<string, number>;
};

export type Clock = () => number;
type Sleep = (ms: number) => Promise<void>;

const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ignore = () => undefined;

export function createSnapshotState<T>(): SnapshotState<T> {
  return {
    snapshots: new Map(),
    running: new Map(),
    queued: new Map(),
    lastStartedAt: new Map(),
    failedAt: new Map(),
  };
}

export type RefreshOptions = {
  clock?: Clock;
  sleep?: Sleep;
  // The copy returned comes from a download that started at or after this
  // time. A download that began earlier may predate the change (an order).
  notBefore?: number;
  // A download this call has to start begins at least this long after the
  // previous download for the key began (bursts of orders).
  minGapMs?: number;
};

/**
 * Downloads a fresh copy for `key`, sharing a download that is running or
 * planned when it starts late enough for the caller. Otherwise one more
 * download is planned: after the running one, not before `notBefore`, and
 * `minGapMs` after the previous start. Callers that need a later start than
 * the planned download offers ask again once it has run.
 *
 * A failed download leaves the previous copy in place.
 */
export function refreshSnapshot<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  options: RefreshOptions = {},
): Promise<Snapshot<T>> {
  const clock = options.clock ?? Date.now;
  const sleep = options.sleep ?? realSleep;
  const notBefore = options.notBefore ?? Number.NEGATIVE_INFINITY;
  const minGapMs = options.minGapMs ?? 0;

  const running = state.running.get(key);
  if (running && running.startedAt >= notBefore) return running.promise;

  const now = clock();
  const queued = state.queued.get(key);
  if (queued) {
    // Not started yet, so it starts no sooner than now.
    if (Math.max(queued.startedAt, now) >= notBefore) return queued.promise;
    return queued.promise
      .then(ignore, ignore)
      .then(() => refreshSnapshot(state, key, load, options));
  }

  const previousStart = state.lastStartedAt.get(key) ?? Number.NEGATIVE_INFINITY;
  const startAt = Math.max(now, notBefore, previousStart + minGapMs);
  if (!running && startAt <= now) return startDownload(state, key, load, clock);

  const planned: Download<T> = {
    startedAt: startAt,
    promise: (async () => {
      if (running) await running.promise.then(ignore, ignore);
      const wait = startAt - clock();
      if (wait > 0) await sleep(wait);
      state.queued.delete(key);
      return startDownload(state, key, load, clock);
    })(),
  };
  state.queued.set(key, planned);
  return planned.promise;
}

function startDownload<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  clock: Clock,
): Promise<Snapshot<T>> {
  const startedAt = clock();
  state.lastStartedAt.set(key, startedAt);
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
  // A copy older than this is refused by readFresh, and refreshed.
  maxAgeMs: number;
  // Start the next download once the copy is this old (default maxAgeMs).
  // Below maxAgeMs, the copy keeps being served while the next one downloads.
  refreshAfterMs?: number;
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
  if (state.running.has(key) || state.queued.has(key)) return;
  const failedAt = state.failedAt.get(key);
  if (failedAt !== undefined && now - failedAt < options.retryAfterMs) return;
  refreshSnapshot(state, key, load, { clock: options.clock }).catch(ignore);
}

/**
 * The copy for `key` while its download started at most `maxAgeMs` ago,
 * otherwise undefined (the caller then asks Medusa directly). Past
 * `refreshAfterMs`, or with no copy, one background download starts; this call
 * never waits for it.
 */
export function readFresh<T>(
  state: SnapshotState<T>,
  key: string,
  load: () => Promise<T>,
  options: ReadOptions,
): T | undefined {
  const now = (options.clock ?? Date.now)();
  const snapshot = state.snapshots.get(key);
  const age = snapshot ? now - snapshot.startedAt : Number.POSITIVE_INFINITY;
  if (age > (options.refreshAfterMs ?? options.maxAgeMs)) {
    refreshInBackground(state, key, load, now, options);
  }
  return snapshot && age <= options.maxAgeMs ? snapshot.value : undefined;
}

/**
 * Any existing copy, at once; one older than `refreshAfterMs` (default
 * `maxAgeMs`) is refreshed in the background for the next caller. With no
 * copy yet, waits for the first download (and throws if it fails).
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
    if (now - snapshot.startedAt > (options.refreshAfterMs ?? options.maxAgeMs)) {
      refreshInBackground(state, key, load, now, options);
    }
    return snapshot.value;
  }
  return (await refreshSnapshot(state, key, load, { clock: options.clock })).value;
}

/**
 * Keeps a state with one key per product (direct lookups) bounded. Does
 * nothing while it holds at most `maxEntries` copies; beyond that, drops the
 * ones older than `maxAgeMs`, then the oldest.
 */
export function trimSnapshots<T>(
  state: SnapshotState<T>,
  options: { maxEntries: number; maxAgeMs: number; now: number },
): void {
  const { maxEntries, maxAgeMs, now } = options;
  if (state.snapshots.size <= maxEntries) return;
  const drop = (key: string) => {
    state.snapshots.delete(key);
    state.lastStartedAt.delete(key);
    state.failedAt.delete(key);
  };
  for (const [key, snapshot] of state.snapshots) {
    if (now - snapshot.startedAt > maxAgeMs) drop(key);
  }
  for (const key of state.snapshots.keys()) {
    if (state.snapshots.size <= maxEntries) break;
    drop(key);
  }
  for (const [key, at] of state.failedAt) {
    if (now - at > maxAgeMs && !state.snapshots.has(key)) state.failedAt.delete(key);
  }
  for (const [key, at] of state.lastStartedAt) {
    if (now - at > maxAgeMs && !state.snapshots.has(key)) state.lastStartedAt.delete(key);
  }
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

type Snapshot<T> = { items: T[]; updatedAt: number; version?: string };

export type CatalogSource = "notion" | "cached" | "bundled";
type Result<T> = Snapshot<T> & { source: CatalogSource; stale: boolean; refreshFailed: boolean };

const freshnessMs = 5 * 60 * 1000;
const retryDelayMs = 15 * 1000;

export function createCatalogReader<T>(
  load: () => Promise<T[]>,
  bundled: Snapshot<T>,
  now = Date.now,
) {
  let current: Snapshot<T> | undefined;
  let result: Result<T> | undefined;
  let retryAfter = 0;
  let pending: Promise<Result<T>> | undefined;

  return function read(force = false): Promise<Result<T>> {
    if (pending) return pending;
    if (!force && result && now() < retryAfter) return Promise.resolve(result);

    pending = Promise.resolve().then(load).then(
      (items): Result<T> => {
        const updatedAt = now();
        current = { items, updatedAt };
        retryAfter = updatedAt + freshnessMs;
        return { ...current, source: "notion", stale: false, refreshFailed: false };
      },
      (): Result<T> => {
        retryAfter = now() + retryDelayMs;
        return {
          ...(current ?? bundled),
          source: current ? "cached" : "bundled",
          stale: true,
          refreshFailed: true,
        };
      },
    ).then((snapshot) => {
      result = snapshot;
      return snapshot;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

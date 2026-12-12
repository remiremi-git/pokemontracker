import type { CatalogSource } from "./catalogReader";
import type { RuntimeAbility, RuntimeMove } from "../packages/notion-sync/src/runtime-schema";

type CatalogSnapshot<T> = {
  items: T[];
  loading: boolean;
  error: boolean;
  source: CatalogSource | null;
  updatedAt: number | null;
};

export function createCatalogClient<T>(key: "moves" | "abilities", request = fetch) {
  const initial: CatalogSnapshot<T> = {
    items: [], loading: true, error: false, source: null, updatedAt: null,
  };
  const storageKey = "pokemon-tracker:reference-catalog:" + key + ":v1";
  let snapshot = initial;

  function readSavedSnapshot(): CatalogSnapshot<T> | null {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (!Array.isArray(saved?.items) || !saved.items.every((item: T & {name?: string}) => typeof item?.name === "string")) return null;
      return {...initial, items:saved.items, source:"cached", updatedAt:saved.updatedAt ?? null};
    } catch {
      return null;
    }
  }

  function saveSnapshot(items: T[], updatedAt: number | null) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({items, updatedAt}));
    } catch {
      // The in-memory catalog still works when storage is full or disabled.
    }
  }
  let pending: Promise<CatalogSnapshot<T>> | undefined;
  let pendingForce = false;
  let lastAttempt = 0;
  const listeners = new Set<() => void>();

  function update(next: CatalogSnapshot<T>) {
    snapshot = next;
    for (const listener of listeners) listener();
    return next;
  }

  function load(force = false): Promise<CatalogSnapshot<T>> {
    if (pending) return force && !pendingForce ? pending.then(() => load(true)) : pending;
    const maxAge = snapshot.error ? 15_000 : 60_000;
    if (!force && lastAttempt && Date.now() - lastAttempt < maxAge) return Promise.resolve(snapshot);

    pendingForce = force;
    pending = Promise.resolve().then(async () => {
      update({ ...(snapshot.source ? snapshot : readSavedSnapshot() ?? snapshot), loading: true });
      try {
        const response = await request("/api/all-" + key, force ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceRefresh: true }),
        } : undefined);
        if (!response.ok) throw new Error("Catalog request failed");
        const data = await response.json();
        if (!Array.isArray(data[key]) || data.unavailable) throw new Error("Catalog unavailable");
        if (data.source === "bundled" && snapshot.source === "cached") {
          return update({...snapshot, loading:false, error:true});
        }
        if (data.source !== "bundled") saveSnapshot(data[key], data.updatedAt ?? null);
        return update({
          items: data[key],
          loading: false,
          error: data.refreshFailed === true,
          source: data.source ?? "notion",
          updatedAt: data.updatedAt ?? null,
        });
      } catch {
        return update({ ...snapshot, loading: false, error: true,
          source: snapshot.source === "notion" ? "cached" : snapshot.source });
      }
    }).finally(() => {
      lastAttempt = Date.now();
      pending = undefined;
    });
    return pending;
  }

  return {
    load,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initial,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const moveCatalog = createCatalogClient<RuntimeMove>("moves");
export const abilityCatalog = createCatalogClient<RuntimeAbility>("abilities");

import type { RuntimeAbilityDataset, RuntimeDataManifest, RuntimeMoveDataset } from "./runtime-types.js";
import { getCachedRuntimeData, replaceCachedRuntimeData } from "./storage.js";

type RefreshResult = { updated: boolean; version?: string; error?: string };
const refreshes = new Map<string, Promise<RefreshResult>>();

export function checkForDataUpdates(manifestUrl: string): Promise<RefreshResult> {
  const existing = refreshes.get(manifestUrl);
  if (existing) return existing;
  const pending = refresh(manifestUrl).finally(() => refreshes.delete(manifestUrl));
  refreshes.set(manifestUrl, pending);
  return pending;
}

async function refresh(manifestUrl: string): Promise<RefreshResult> {
  try {
    const cached = await getCachedRuntimeData();
    const manifest = await fetchJson(manifestUrl) as RuntimeDataManifest;
    if (!manifest?.version || !Number.isFinite(Date.parse(manifest.updatedAt)) ||
        !manifest.urls?.moves || !manifest.urls?.abilities) {
      throw new Error("Invalid runtime manifest");
    }
    if (cached.manifest?.version === manifest.version && cached.movesByName && cached.abilitiesByName) {
      return { updated: false, version: manifest.version };
    }
    const [moves, abilities] = await Promise.all([
      fetchJson(new URL(manifest.urls.moves, manifestUrl).href) as Promise<RuntimeMoveDataset>,
      fetchJson(new URL(manifest.urls.abilities, manifestUrl).href) as Promise<RuntimeAbilityDataset>,
    ]);
    if (!moves || !abilities ||
        ![moves, abilities].every((data) => data.version === manifest.version && data.updatedAt === manifest.updatedAt) ||
        !isCatalog(moves.moves) || !isCatalog(abilities.abilities)) {
      throw new Error("Incomplete runtime catalog version");
    }
    await replaceCachedRuntimeData({ manifest, moves, abilities });
    return { updated: true, version: manifest.version };
  } catch (error) {
    return { updated: false, error: error instanceof Error ? error.message : "refresh_failed" };
  }
}

function isCatalog(items: unknown): boolean {
  return Array.isArray(items) && items.length > 0 && items.every((item) =>
    typeof item?.name === "string" && !!item.name &&
    typeof item.normalizedName === "string" && !!item.normalizedName &&
    typeof item.effect === "string",
  );
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Catalog request returned HTTP " + response.status);
  return response.json();
}

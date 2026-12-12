import { normalizeNotionId } from "./normalize";
import type { FetchLike } from "./notion-client";

type Entry = { title: string; expires: number };
const server = globalThis as typeof globalThis & {
  trackerRelationTitles?: WeakMap<object, Map<string, Map<string, Entry>>>;
  trackerDefaultTitleScope?: object;
};
const pools = server.trackerRelationTitles ??= new WeakMap();
const defaultScope = server.trackerDefaultTitleScope ??= {};

export function relationTitles(token: string, transport?: FetchLike) {
  const scope = transport ?? defaultScope;
  let accounts = pools.get(scope);
  if (!accounts) pools.set(scope, accounts = new Map());
  let entries = accounts.get(token);
  if (!entries) accounts.set(token, entries = new Map());
  const cache = entries;
  return {
    get(id: string) {
      const key = normalizeNotionId(id);
      const entry = cache.get(key);
      if (entry && entry.expires > Date.now()) return entry.title;
      cache.delete(key);
    },
    put(id: string, title: string) {
      const key = normalizeNotionId(id);
      cache.delete(key);
      if (cache.size >= 4096) cache.delete(cache.keys().next().value!);
      cache.set(key, { title, expires: Date.now() + 5 * 60_000 });
    },
  };
}

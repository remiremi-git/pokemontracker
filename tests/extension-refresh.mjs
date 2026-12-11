import assert from "node:assert/strict";
import { test } from "node:test";
import { checkForDataUpdates } from "../apps/tracker-extension/dist/dataClient.js";
import { getCachedRuntimeData } from "../apps/tracker-extension/dist/storage.js";

test("an incomplete extension refresh leaves the previous move and ability lookups available", async (t) => {
  const updatedAt = "2026-12-01T00:00:00.000Z";
  const entries = (name) => [{ name, normalizedName: name.toLowerCase(), effect: "Fixture" }];
  const manifest = (version) => ({
    version, updatedAt, urls: { moves: "https://tracker.test/moves", abilities: "https://tracker.test/abilities" },
  });
  const state = {
    pokemonRuntimeManifest: manifest("v1"),
    pokemonRuntimeMovesByName: { oldmove: entries("OldMove")[0] },
    pokemonRuntimeAbilitiesByName: { oldability: entries("OldAbility")[0] },
  };
  let writes = 0;
  let attempts = 0;
  const oldFetch = globalThis.fetch;
  const oldChrome = globalThis.chrome;
  t.after(() => { globalThis.fetch = oldFetch; globalThis.chrome = oldChrome; });
  globalThis.chrome = { runtime: {}, storage: { local: {
    get(_keys, complete) { complete(structuredClone(state)); },
    set(values, complete) { writes++; Object.assign(state, structuredClone(values)); complete(); },
  } } };
  let interrupted = true;
  globalThis.fetch = async (url) => {
    attempts++;
    if (url.endsWith("/manifest")) return Response.json(manifest("v2"));
    if (url.endsWith("/moves")) return Response.json({ version: "v2", updatedAt, moves: entries("NewMove") });
    return Response.json({ version: interrupted ? "v1" : "v2", updatedAt, abilities: entries("NewAbility") });
  };
  const url = "https://tracker.test/manifest";
  const refresh = checkForDataUpdates(url);
  assert.equal(refresh, checkForDataUpdates(url));
  assert.match((await refresh).error, /Incomplete/);
  assert.equal(attempts, 3);
  assert.equal(writes, 0);
  const cached = await getCachedRuntimeData();
  assert.equal(cached.movesByName.oldmove.name, "OldMove");
  assert.equal(cached.abilitiesByName.oldability.name, "OldAbility");

  interrupted = false;
  assert.deepEqual(await checkForDataUpdates(url), { updated: true, version: "v2" });
  assert.equal(writes, 1);
  const latest = await getCachedRuntimeData();
  assert.equal(latest.movesByName.newmove.name, "NewMove");
  assert.equal(latest.abilitiesByName.newability.name, "NewAbility");
});

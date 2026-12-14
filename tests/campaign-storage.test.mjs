import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalStorageCampaignStore } from "../lib/persistence/localstorage.ts";

function openStore(t) {
  const records = new Map();
  const storage = {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  };
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  globalThis.window = {};
  t.after(() => {
    delete globalThis.window;
    if (originalStorage) {
      Object.defineProperty(globalThis, "localStorage", originalStorage);
    } else {
      delete globalThis.localStorage;
    }
  });
  return storage;
}

test("a committed save is immediately readable by a reopened store", async (t) => {
  openStore(t);
  const store = createLocalStorageCampaignStore();
  const first = await store.create("First", { combatants: [] });
  const second = await store.create("Second", { combatants: [{ name: "Eevee" }] });
  const edited = { combatants: [{ name: "Pikachu", totalStats: { HP: 13 } }] };

  store.save(first, edited);
  const reopened = createLocalStorageCampaignStore();

  assert.deepEqual(await reopened.load(first), edited);
  assert.deepEqual(await reopened.load(second), { combatants: [{ name: "Eevee" }] });
});

test("a legacy campaign export still imports and preserves its encounter state", async (t) => {
  openStore(t);
  const store = createLocalStorageCampaignStore();
  const state = {
    combatants: [{ name: "Pikachu" }],
    noncombatants: [],
    activeIndex: 0,
    turnsTakenThisRound: [0],
    round: 1,
  };
  const id = await store.importCampaign(JSON.stringify({
    meta: { name: "Legacy encounter", version: 1 },
    state,
  }));

  assert.equal(await store.getActiveId(), id);
  assert.deepEqual((JSON.parse(await store.exportCampaign(id))).state, state);
});

test("rejecting a malformed import preserves the current campaign and index", async (t) => {
  openStore(t);
  const store = createLocalStorageCampaignStore();
  const state = { combatants: [{ name: "Pikachu" }] };
  const id = await store.create("Original", state);
  const originalIndex = await store.list();

  for (const invalidState of [null, { combatants: true }, { trainers: [null] }]) {
    const json = JSON.stringify({ meta: { name: "Broken" }, state: invalidState });
    await assert.rejects(async () => store.importCampaign(json), /Invalid campaign/);
    assert.equal(await store.getActiveId(), id);
    assert.deepEqual(await store.list(), originalIndex);
    assert.deepEqual(await store.load(id), state);
  }
});

test("a failed write preserves the saved record and can be retried", async (t) => {
  const storage = openStore(t);
  const store = createLocalStorageCampaignStore();
  const initial = { combatants: [{ name: "Pikachu", totalStats: { HP: 19 } }] };
  const latest = { combatants: [{ name: "Pikachu", totalStats: { HP: 13 } }] };
  const id = await store.create("Recoverable", initial);
  const write = storage.setItem;
  storage.setItem = () => {
    throw new Error("Storage quota exceeded");
  };

  await assert.rejects(async () => store.save(id, latest), /quota exceeded/);
  assert.deepEqual(await store.load(id), initial);

  storage.setItem = write;
  store.save(id, latest);
  assert.deepEqual(await store.load(id), latest);
});

test("a stale tab cannot overwrite a newer encounter", t=>{
  openStore(t);
  const first=createLocalStorageCampaignStore(), second=createLocalStorageCampaignStore();
  const id=first.create("Battle",{round:1});
  first.load(id); second.load(id);
  first.save(id,{round:2});
  assert.throws(()=>second.save(id,{round:3}),/Another tab/);
  assert.deepEqual(second.load(id),{round:2});
});

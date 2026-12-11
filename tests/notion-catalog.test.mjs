import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
// Match the app's extensionless TypeScript imports under the Node test runner.
require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
};
const { fetchRoster } = require("../packages/notion-sync/src/roster.ts");
const { mergeNotionRoster } = require("../lib/mergeNotionRoster.ts");
const { createCatalogReader } = require("../lib/catalogReader.ts");
const { createCatalogClient } = require("../lib/catalogClient.ts");
const { calculateDamage, normalizeWeather } = require("../lib/damageRules.ts");
const { buildManifest, writePublishedRuntimeData } = require("../packages/notion-sync/src/publisher.ts");
const { createFileSystemUploadTarget } = require("../packages/notion-sync/src/upload-targets.ts");

const title = (name) => [{ plain_text: name }];
const relation = (...ids) => ({ relation: ids.map((id) => ({ id })) });
const page = (id) => ({
  id, properties: { Name: { title: title(id) }, Trainer: relation("other", "linked"), Species: relation("species") },
});

test("roster selects the linked relation, follows pagination, and reads shared titles once", async () => {
  let pages = 0;
  let titles = 0;
  const records = await fetchRoster("test-token", "db", ["LINKED"], async (url, input) => {
    assert.ok(input.signal instanceof AbortSignal);
    if (url.endsWith("/query")) {
      const body = JSON.parse(input.body);
      assert.equal(body.filter.or[0].relation.contains, "linked");
      pages++;
      if (pages === 1) return Response.json({ results: [page("first")], has_more: true, next_cursor: "next" });
      assert.equal(body.start_cursor, "next");
      return Response.json({ results: [page("first"), page("second")], has_more: false });
    }
    titles++;
    return Response.json({ properties: { Title: { title: title("Pikachu") } } });
  });
  assert.equal(pages, 2);
  assert.equal(titles, 1);
  assert.deepEqual(records.map((record) => [record.notionId, record.trainerNotionId, record.speciesName]), [
    ["first", "linked", "Pikachu"], ["second", "linked", "Pikachu"],
  ]);
});

test("a failed page or relation rejects the whole import while a valid empty query succeeds", async () => {
  const run = (mock) => fetchRoster("token", "db", ["linked"], mock);
  assert.deepEqual(await run(async () => Response.json({ results: [], has_more: false })), []);
  await assert.rejects(run(async (url) => url.endsWith("/query")
    ? Response.json({ results: [page("first")], has_more: false })
    : new Response("", { status: 429 })), /429/);
  await assert.rejects(run(async (_url, input) => JSON.parse(input.body).start_cursor
    ? new Response("", { status: 504 })
    : Response.json({ results: [page("first")], has_more: true, next_cursor: "next" })), /504/);
  await assert.rejects(run(async () => Response.json({
    results: [], has_more: true, next_cursor: "unchanging",
  })), /pagination/);
});

test("import updates by record ID, never duplicates, and preserves encounter progress", () => {
  const original = {
    combatants: [{ uid: "preserved", notionId: "existing-id", totalStats: { HP: 3, PP: 4, maxHP: 50 },
      status: { name: "Burn", turns: 2 }, priority: 1 }],
    noncombatants: [], trainers: [{ id: "local", notionId: "linked" }],
    round: 2, activeIndex: 0, turnsTakenThisRound: [0], historyEntries: [{ title: "Round 2 Start" }],
  };
  const existing = {
    notionId: "existingid", trainerNotionId: "linked", name: "Renamed", baseStats: { baseHP: 10 }, moves: ["Tackle"],
  };
  const newcomer = { ...existing, notionId: "new-id", name: "New" };
  const merge = (state) => mergeNotionRoster(state, [existing, newcomer, newcomer], () => undefined, () => null);
  const once = merge(original);
  assert.deepEqual(merge(once), once);
  assert.equal(once.noncombatants.length, 1);
  assert.equal(once.combatants[0].name, "Renamed");
  for (const key of ["uid", "status", "totalStats", "priority"]) {
    assert.deepEqual(once.combatants[0][key], original.combatants[0][key]);
  }
  for (const key of ["activeIndex", "turnsTakenThisRound", "historyEntries", "round"]) {
    assert.deepEqual(once[key], original[key]);
  }
});

test("catalog requests coalesce and distinguish live empty, cached stale, and bundled data", async () => {
  let calls = 0;
  let fail = true;
  const reader = createCatalogReader(async () => {
    calls++;
    if (fail) throw new Error("unavailable");
    return [];
  }, { items: ["bundled"], updatedAt: 1 }, () => 1000);
  const first = reader();
  assert.equal(first, reader());
  assert.equal((await first).source, "bundled");
  fail = false;
  const live = await reader(true);
  assert.equal(live.source, "notion");
  assert.deepEqual(live.items, []);
  fail = true;
  const cached = await reader(true);
  assert.equal(cached.source, "cached");
  assert.deepEqual(cached.items, []);
  assert.equal(calls, 3);
});

test("catalog consumers share the network request and a failed refresh keeps their items", async () => {
  let calls = 0;
  const client = createCatalogClient("moves", async () => {
    calls++;
    return calls === 1
      ? Response.json({ moves: [{ name: "Tackle" }], source: "notion" })
      : new Response("", { status: 502 });
  });
  const first = client.load();
  assert.equal(client.load(), first);
  assert.equal((await first).items[0].name, "Tackle");
  const stale = await client.load(true);
  assert.equal(stale.source, "cached");
  assert.equal(stale.items[0].name, "Tackle");
  assert.equal(calls, 2);
});

test("a publishing interruption leaves the prior manifest and its two datasets readable", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "tracker-publish-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = path.join(directory, "stage");
  const target = path.join(directory, "live");
  const fixture = (version) => {
    const updatedAt = "2026-12-01T00:00:00.000Z";
    return {
      manifest: buildManifest({ version, updatedAt, publicBaseUrl: "https://tracker.test" }),
      moves: { version, updatedAt, moves: [{ name: "Move" }] },
      abilities: { version, updatedAt, abilities: [{ name: "Ability" }] },
    };
  };
  const store = createFileSystemUploadTarget(target);
  await store.upload(await writePublishedRuntimeData(fixture("v1"), output));
  const second = await writePublishedRuntimeData(fixture("v2"), output);
  await store.upload(second.slice(0, 1));
  const liveManifest = async () => JSON.parse(await readFile(path.join(target, "manifest.json"), "utf8"));
  assert.equal((await liveManifest()).version, "v1");
  for (const url of Object.values((await liveManifest()).urls)) {
    const json = JSON.parse(await readFile(path.join(target, new URL(url).pathname.slice(1)), "utf8"));
    assert.equal(json.version, "v1");
  }
  await store.upload(second.slice(1));
  assert.equal((await liveManifest()).version, "v2");

  const third = fixture("v2");
  third.abilities.abilities[0].name = "Different";
  await assert.rejects(writePublishedRuntimeData(third, output), /already contains different data/);
  await assert.rejects(writePublishedRuntimeData({ ...third, moves: { ...third.moves, moves: [] } }, output), /complete matching version/);
});

test("extracted damage retains type immunities, weather, status, and critical behavior", () => {
  const attacker = { level: 25, types: ["Fire"], totalStats: { Attack: 30 } };
  const defender = { types: ["Grass"], totalStats: { Defense: 20 } };
  const opts = { attackStat: "Attack", defenseStat: "Defense", moveType: "Fire", crit: false,
    ignoreStatus: false, isPhysical: true, movePower: 50, weather: normalizeWeather(),
    stabMultiplier: 1.25, overrideEffectivity: "Auto", effectivityScaling: "Strong" };
  assert.equal(calculateDamage(attacker, defender, opts), 50);
  assert.equal(calculateDamage(attacker, defender, { ...opts, crit: true }), 100);
  assert.equal(calculateDamage(attacker, defender, { ...opts, weather: { type: "Rain" } }), 25);
  assert.equal(calculateDamage({ ...attacker, status: { name: "Burn" } }, defender, opts), 28);
  assert.equal(calculateDamage(attacker, { ...defender, types: ["Ghost"] }, { ...opts, moveType: "Normal" }), 0);
});

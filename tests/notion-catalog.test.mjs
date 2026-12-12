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
  id, properties: { Name: { title: title(id) }, Trainer: relation("other", "linked"), "Moves Known": relation(), Species: relation("species") },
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
    : new Response("", { status: 429, headers: { "Retry-After": "9" } })), /429/);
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

test("warm catalogs resolve move IDs, paginated assignments stay on the correct Pokémon, and removed moves clear", async () => {
  const { createRosterSync } = require("../packages/notion-sync/src/roster.ts");
  const { fetchAllMovesFromNotion } = require("../packages/notion-sync/src/fetchers.ts");
  const assignments = { ...relation("m-1"), id: "a%3Ab", has_more: true };
  const mon = { id: "tuco", properties: { Name: {title:title(".Tuco.")}, Trainer:relation("linked"), "Moves Known":assignments } };
  const mock = async url => {
    if (url.endsWith("databases/moves/query")) return Response.json({results:["Bite","Flamethrower"].map((name,i)=>({
      id:"m"+(i+1), properties:{Name:{title:title(name)}},
    }))});
    if (url.endsWith("databases/db/query")) return Response.json({results:[mon]});
    if (url.includes("properties/a%3Ab")) {
      const last=url.includes("start_cursor=");
      return Response.json({results:[{relation:{id:last?"M-2":"m-1"}}],has_more:!last,next_cursor:last?null:"next"});
    }
    throw Error("Unexpected upstream title lookup");
  };
  await fetchAllMovesFromNotion({notionToken:"t",movesDatabaseId:"moves"},mock);
  const sync=createRosterSync("t","db",{},mock);
  const result=await sync(["linked"]);
  assert.deepEqual(result.pokemon[0].moves,["Bite","Flamethrower"]);
  assert.equal(result.metrics.titleReads,0);
  assert.equal(result.metrics.cacheHits,2);
  mon.properties["Moves Known"]=relation();
  assert.deepEqual((await sync(["linked"])).pokemon[0].moves,[]);
  delete mon.properties["Moves Known"];
  await assert.rejects(sync(["linked"]),/Missing Moves Known/);
});

test("a long throttle checkpoints the exact cursor, keeps the roster untouched, and resumes once", async () => {
  const { createRosterSync } = require("../packages/notion-sync/src/roster.ts");
  const { readRosterSync } = require("../lib/readRosterSync.ts");
  const calls=[];
  const makeRow=(id,move)=>({ id,properties:{Name:{title:title(id)},Trainer:relation("linked"),"Moves Known":relation(move)} });
  let interrupted=false;
  const mock=async(url,init)=>{
    if(url.endsWith("/query")){
      const cursor=JSON.parse(init.body).start_cursor;
      calls.push(cursor??"first");
      if(!cursor)return Response.json({results:[makeRow("one","bite")],has_more:true,next_cursor:"next"});
      if(!interrupted){interrupted=true;return Response.json({additional_data:{rate_limit_reason:"collection_router_too_many_requests"}},{status:429,headers:{"Retry-After":"7"}})}
      return Response.json({results:[makeRow("two","flame")],has_more:false});
    }
    calls.push(url.split("/").pop());
    return Response.json({properties:{Name:{title:title(url.endsWith("bite")?"Bite":"Flamethrower")}}});
  };
  const sync=createRosterSync("t","db",{},mock);
  const saved={combatants:[],noncombatants:[],round:1,trainers:[{id:"x",notionId:"linked"}]};
  let campaign=structuredClone(saved), commits=0;
  const request=async()=>{
    try {const result=await sync(["linked"]);assert.equal(result.metrics.resumed,true);return Response.json(result);}
    catch(e){assert.equal(e.retryAfter,7);return Response.json({error:e.message},{status:429,headers:{"Retry-After":"7"}});}
  };
  const records=await readRosterSync(["linked"],()=>true,seconds=>{
    assert.equal(seconds,7);assert.deepEqual(campaign,saved);assert.deepEqual(calls,["first","next"]);
  },request,ms=>new Promise(resolve=>setTimeout(resolve,ms)));
  campaign=mergeNotionRoster(campaign,records,()=>undefined,()=>null); commits++;
  assert.equal(commits,1);assert.deepEqual(calls,["first","next","next","bite","flame"]);
  assert.deepEqual(campaign.noncombatants.map(c=>c.moves),[["Bite"],["Flamethrower"]]);
  const repeat=await sync(["linked"]);assert.equal(repeat.metrics.requests,2);assert.equal(repeat.metrics.cacheHits,2);
});

test("shared retry queue honors 529 and Retry-After, excludes blocked requests and bounds retries", async () => {
  const { createNotionRequester }=require("../packages/notion-sync/src/notion-client.ts");
  let now=0, tries=0;
  const calls=[];
  const config={notionToken:"token",metrics:{requests:0,retries:0,rateLimits:{}}};
  const request=createNotionRequester(async url=>{
    calls.push([url.split("/").pop(),now]);
    if(url.endsWith("one") && tries++===0)return Response.json({code:"service_overload"},{status:529,headers:{"Retry-After":"3"}});
    if(url.endsWith("blocked"))return Response.json({additional_data:{rate_limit_reason:"public_api_request_blocked"}},{status:429});
    if(url.endsWith("repeat"))return new Response("",{status:429});
    return Response.json({});
  },{now:()=>now,sleep:async ms=>{now+=ms;}});
  await Promise.all([request("one",config),request("two",config)]);
  assert.deepEqual(calls,[["one",0],["two",3000],["one",3360]]);
  assert.equal(config.metrics.rateLimits.service_overload,1);
  await assert.rejects(request("blocked",config), e=>!e.retryable);
  await assert.rejects(request("repeat",config), e=>e.retryable);
  assert.equal(calls.filter(([name])=>name==="repeat").length,3);
});

test("sync matches a unique existing local participant, updates linked copies, and avoids ambiguous names", () => {
  const local={uid:"existing",name:".Tuco.",moves:[],trainerId:"trainer",totalStats:{HP:3}};
  const record={notionId:"row",name:".Tuco.",trainerNotionId:"linked",moves:["Flamethrower"],baseStats:{}};
  const merge=(combatants,noncombatants=[])=>mergeNotionRoster({combatants,noncombatants,trainers:[{id:"trainer",notionId:"linked"}],round:1},
    [record],()=>undefined,()=>null);
  const result=merge([local]);
  assert.deepEqual(result.combatants[0].moves,["Flamethrower"]);
  assert.equal(result.combatants[0].uid,"existing");assert.equal(result.combatants[0].totalStats.HP,3);
  assert.equal(result.noncombatants.length,0);
  const linked={...local,notionId:"row"};
  assert.deepEqual(merge([linked],[{...linked,uid:"reserve"}]).noncombatants[0].moves,record.moves);
  const repaired=merge([local],[{...linked,uid:"reserve",totalStats:{HP:12}}]);
  assert.deepEqual(repaired.combatants[0].moves,record.moves);
  assert.equal(repaired.combatants[0].uid,local.uid);
  assert.equal(repaired.combatants[0].totalStats.HP,3);
  assert.equal(repaired.noncombatants.length,1);
  assert.equal(repaired.noncombatants[0].uid,"reserve");
  assert.equal(repaired.noncombatants[0].totalStats.HP,12);
  assert.deepEqual(merge(repaired.combatants,repaired.noncombatants),repaired);
  const ambiguous=merge([local,{...local,uid:"second"}]);
  assert.equal(ambiguous.noncombatants.length,1);
  assert.deepEqual(ambiguous.combatants[0].moves,[]);
});

test("retry exhaustion or campaign change yields no partial records to apply", async () => {
  const { readRosterSync } = require("../lib/readRosterSync.ts");
  const saved={combatants:[{moves:["Bite"],totalStats:{HP:7}}]};
  let current=saved, attempts=0;
  const limited=async()=>{attempts++;return Response.json({pokemon:[{moves:[]}],error:"Retry later"},{status:429,headers:{"Retry-After":"1"}})};
  const apply=async(isCurrent)=>{
    const records=await readRosterSync(["trainer"],isCurrent,()=>{},limited,async()=>{});
    current={combatants:records};
  };
  await assert.rejects(apply(()=>true),/Retry later/);
  assert.equal(attempts,3);assert.equal(current,saved);
  attempts=0;
  await assert.rejects(apply(()=>attempts===0),/campaign changed/);
  assert.equal(attempts,1);assert.equal(current,saved);
});

test("derived stats, legacy fractions, stage modifiers and special criticals use whole stats", () => {
  const derive = require("../lib/computeDerivedStats.ts").default;
  const { effectiveSpeed } = require("../lib/encounterOrder.ts");
  const { explainDamage } = require("../lib/damageRules.ts");
  const stats = derive({ level: 7, baseHP: 43, baseSpeed: 65, baseAttack: 57, baseDefense: 61, baseSpAttack: 64, baseSpDefense: 42 });
  assert.equal(stats.Speed, 19);
  assert.equal(stats.Attack, 17);
  assert.ok(Object.values(stats).every(Number.isInteger));
  const attacker = { totalStats: {Speed: 19.9, SpecialAttack: 19.9}, stageModifiers: {Speed: 1, SpecialAttack: -1}, status: {name:"Frostbite"} };
  assert.equal(effectiveSpeed(attacker), 28);
  const defender = {totalStats: {SpecialDefense: 15.7}, types:["Ice"]};
  const options = {attackStat:"SpecialAttack", defenseStat:"SpecialDefense", isPhysical:false, crit:false,
    ignoreStatus:false, moveType:"Fire", movePower:50, weather:{type:"Hail"}, stabMultiplier:1, overrideEffectivity:"Normal", effectivityScaling:"Strong"};
  const normal = explainDamage(attacker, defender, options);
  assert.equal(normal.attack, 6);
  assert.equal(normal.defense, 22);
  assert.equal(explainDamage(attacker, defender, {...options, crit:true}).attack, 9);
  assert.equal(explainDamage(attacker, defender, {...options, crit:true, ignoreStatus:true}).attack, 19);
});

test("Weakened halves outgoing damage for both categories and respects Ignore Status", () => {
  const { explainDamage } = require("../lib/damageRules.ts");
  const attacker = {level:25, totalStats:{Attack:30, SpecialAttack:30}, secondaryStatuses:[{name:"Weakened",turns:2}]};
  const defender = {types:["Normal"], totalStats:{Defense:20, SpecialDefense:20}};
  for (const isPhysical of [true,false]) {
    const options = {attackStat:isPhysical ? "Attack" : "SpecialAttack", defenseStat:isPhysical ? "Defense" : "SpecialDefense",
      isPhysical, moveType:"Fire", movePower:100, weather:normalizeWeather(), crit:false, ignoreStatus:false,
      stabMultiplier:1, overrideEffectivity:"Auto", effectivityScaling:"Strong"};
    const unpenalized = explainDamage(attacker,defender,{...options,ignoreStatus:true});
    const result = explainDamage(attacker,defender,options);
    assert.equal(result.weakened,0.5);
    assert.equal(result.damage,Math.round(unpenalized.base/2));
    assert.equal(explainDamage(attacker,defender,{...options,overrideEffectivity:"Immune"}).damage,0);
  }
});

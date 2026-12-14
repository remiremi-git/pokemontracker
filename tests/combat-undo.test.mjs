import {test} from "node:test";
import assert from "node:assert/strict";
import {previewReversal, reverseBattle, battleMatches} from "../lib/combatUndo.ts";

const mon = name => ({uid:name, name,totalStats:{HP:20,PP:10},status:{name:"Burn",turns:1}});
const before = {combatants:[mon("A"),mon("B")],noncombatants:[mon("C")],
  activeIndex:0,round:2,turnsTakenThisRound:[1],historyEntries:[],
  weather:{type:"Rain",turnsRemaining:1,isPermanent:false},stabMultiplier:1.5};

test("multi-target damage and history are one guarded reversal",()=>{
  const after = structuredClone(before);
  after.combatants.forEach(m=>m.totalStats.HP=0);
  after.historyEntries.push({id:"hit",title:"Surf",lines:["A and B"]});
  const changes = previewReversal(after,before);
  assert.deepEqual(changes.map(c=>[c.group,c.current,c.restored]),[
    ["A","0","20"],["B","0","20"],["History","Surf\nA and B","Removed"]
  ]);
  const current = {...after,stabMultiplier:2};
  assert.deepEqual(reverseBattle(current,after,before),{...before,stabMultiplier:2});
  const stale = {...current,round:3};
  assert.equal(reverseBattle(stale,after,before),stale);
  assert.ok(battleMatches(after,structuredClone(after)));
});

test("round effects, stage changes and reordering match by identity",()=>{
  const after = structuredClone(before);
  after.combatants.reverse();
  after.combatants[1].status=null;
  after.combatants[1].stageModifiers={Speed:-2};
  after.round++;
  after.turnsTakenThisRound=[];
  after.weather.type="None";
  const changes=previewReversal(after,before);
  assert.deepEqual(changes.map(c=>c.field).sort(),["Acted","Active turn","Initiative","Round","Speed stage","Status","Weather"]);
  assert.equal(changes.find(c=>c.field==="Acted").group,"B");
  assert.equal(changes.find(c=>c.field==="Speed stage").restored,"0");
  assert.deepEqual(reverseBattle(after,after,before),before);
});

test("swap restores both rosters with volatile statuses and points",()=>{
  const after=structuredClone(before);
  [after.noncombatants[0],after.combatants[0]]=[after.combatants[0],after.noncombatants[0]];
  after.noncombatants[0].secondaryStatuses=[{name:"Weakened",turns:2}];
  after.noncombatants[0].totalStats.PP=2;
  const changes=previewReversal(after,before);
  assert.equal(changes.filter(c=>c.field==="Position").length,2);
  assert.ok(changes.some(c=>c.field==="Volatile statuses" && c.current.includes("Weakened")));
  assert.deepEqual(reverseBattle(after,after,before),before);
});

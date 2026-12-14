import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveEndTurn} from "../lib/endTurnEffects.ts";
test("alternate order and weather affect only the acting participant",()=>{
 const ice={name:"Ice",types:["Ice"],totalStats:{HP:64,maxHP:64}};
 const burned={name:"Burned",status:{name:"Burn",turns:1},totalStats:{HP:64,maxHP:64}};
 const {updatedCombatants,damageLog}=resolveEndTurn([ice,burned],1,{type:"Hail"});
 assert.equal(updatedCombatants[0],ice);
 assert.equal(updatedCombatants[1].totalStats.HP,52);
 assert.equal(updatedCombatants[1].status,null);
 assert.deepEqual(damageLog.map(x=>x.source),["Burn","Hail"]);
 assert.equal(burned.totalStats.HP,64);
});
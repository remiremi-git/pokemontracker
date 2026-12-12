import assert from "node:assert/strict";
import test from "node:test";
import { orderEncounter } from "../lib/encounterOrder.ts";

const mon = (uid, Speed) => ({ uid, name: "Eevee", totalStats: { Speed } });
const state = { combatants: [mon("a", 1), mon("b", 8), mon("c", 8)], activeIndex: 2,
  turnsTakenThisRound: [0], swappingCombatantIndex: 1 };

test("legacy order, matching names and speed ties survive sorting and reload", () => {
  const result = orderEncounter(state, state.combatants);
  assert.deepEqual(result.combatants.map(c => c.uid), ["b", "c", "a"]);
  assert.equal(result.activeIndex, 1);
  assert.deepEqual(result.turnsTakenThisRound, [2]);
  assert.equal(result.swappingCombatantIndex, 0);
  const saved = JSON.parse(JSON.stringify(result));
  assert.deepEqual(orderEncounter(saved, saved.combatants), saved);
});

test("priority wins over speed and a reserve inherits its outgoing turn slot", () => {
  const replacement = { ...mon("d", 2), priority: 1 };
  const result = orderEncounter(state, [state.combatants[1], replacement], { from: "c", to: "d" });
  assert.equal(result.combatants[result.activeIndex].uid, "d");
  assert.deepEqual(result.turnsTakenThisRound, []);
  assert.equal(result.swappingCombatantIndex, 1);
});

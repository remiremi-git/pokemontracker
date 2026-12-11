import assert from "node:assert/strict";
import { test } from "node:test";
import { getNextTurnOptions } from "../lib/getNextTurnOptions.ts";

test("previewing a turn leaves completed turns untouched", () => {
  const completed = Object.freeze([0]);
  assert.deepEqual(getNextTurnOptions(4, completed, 1), {
    eligibleIndices: [2, 3],
    completedAfterConfirm: [0, 1],
  });
  assert.deepEqual(completed, [0]);
});

test("opening and empty encounters have no turn to mark", () => {
  assert.deepEqual(getNextTurnOptions(2, [], -1), {
    eligibleIndices: [0, 1],
    completedAfterConfirm: [],
  });
  assert.deepEqual(getNextTurnOptions(0, [], -1), {
    eligibleIndices: [],
    completedAfterConfirm: [],
  });
});

test("each participant acts once after an override and the final turn has no candidates", () => {
  let activeIndex = 6;
  let completed = [];
  for (let turn = 0; turn < 8; turn++) {
    const next = getNextTurnOptions(8, completed, activeIndex);
    assert.equal(next.eligibleIndices.includes(activeIndex), false);
    assert.equal(next.eligibleIndices.length, 7 - turn);
    completed = next.completedAfterConfirm;
    activeIndex = next.eligibleIndices[0];
  }
  assert.deepEqual([...new Set(completed)].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
});

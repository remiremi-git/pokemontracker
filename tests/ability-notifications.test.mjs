import assert from "node:assert/strict";
import { test } from "node:test";
import { abilityNotice } from "../lib/abilityNotifications.ts";

test("reminders follow the holder and category, including legacy and hyphenated categories", () => {
  const walrein = {name: "Walrein", ability: " thick fat "};
  const catalog = [{name: "Thick Fat", category: "On-Hit", effect: "Half damage from Fire and Ice."}];
  assert.equal(abilityNotice(catalog, walrein, ["On Hit"]).ability.effect, catalog[0].effect);
  assert.equal(abilityNotice(catalog, walrein, ["On Move"]), null);
  assert.equal(abilityNotice(catalog, {ability: "Other"}, ["On Hit"]), null);
  assert.ok(abilityNotice([{...catalog[0], category:"ETB"}], walrein, ["On Enter"]));
});

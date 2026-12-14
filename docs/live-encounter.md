# Live encounters

The campaign record owns the roster, HP, round, weather and history. The browser stores the existing versioned campaign document through `useCampaignPersistence`. The live view reads the same document as campaign import and export.

`EncounterWorkspace` owns inspection and move selection. Selecting a different participant or changing turns clears the local preview. Loaded move references come from the shared catalog client. Target selection and preview run locally. `damageRules` computes the result and the factors displayed for each target.

`InitiativeTracker` commits damage, recoil and the grouped history entry in the apply event. Confirming Next Turn applies end-of-turn effects and advances initiative. The final actor also triggers the round transition. Changes to those effects belong in the encounter logic.

`orderEncounter` maps saved positions to participant UIDs against the incoming roster, sorts by priority and effective speed, then writes positions in the resulting order. Ties retain their input order. A reserve substitution inherits the outgoing turn slot. Names are display labels, including when two participants share one.

## Milestone 5 · Recover the last combat action

Choose Undo or press Z to review current and restored values. Expand a move's history row for the full log. Cancel or Escape leaves the action intact. Confirm undo restores the previous battle state through the usual campaign save. It consumes the single checkpoint. There is no redo or replay of damage rolls or ability reminders.

Each committed encounter change replaces the checkpoint. Applying a move and advancing the turn are separate actions. A confirmed priority or turn selection can replace a round transition. Settings and navigation are separate from the battle snapshot. Reload, campaign activation, trainer changes, history deletion, roster purge and a committed Notion sync discard the checkpoint. Undo never writes to Notion.

### Feature selection

A ten-participant scenario with two damaged targets and a timed status informed this ranking. Frequency and time savings are estimates. Only undo ships in this release.

1. Undo recovers every affected target and log entry in one confirmation. A mistaken turn can also involve several timers. Recovery is occasional but costly by hand. A session checkpoint avoids schema changes and rules recalculation.
2. A round recap could help every round with little storage cost. A data prototype identified acted participants and one-turn effects. A full version needs to distinguish turn and round clocks, permanent effects and counters that increase.
3. Reusable lineups save setup mainly for recurring encounters. A data prototype reset points and conditions with fresh participant IDs. Saved templates need rules for trainer links, Notion identities, versioning and starting conditions.

Future field effects could use named durations and explicit turn or round timing. Alternate initiative formats would need separate rules for ties, swaps and completed turns. Both should share the same reversal and timer tests.

## Milestone 6 · Visual polish

Lineups and round recaps are deferred. The initiative roster marks the active turn in mint, the inspected row with a blue right edge, and fainted participants by name. A clock shows remaining participant turns. Badly Poisoned counts upward. Weather counts rounds. Motion follows the operating system preference.

Choose the icon in participant details or a species reference to assign your own artwork. The browser stores a 128 px thumbnail per species and site in Cache Storage. No file is uploaded. The species name falls back to the participant name when unknown. Clearing site data or browser eviction removes icons. They are independent of campaigns, exports, Notion and combat undo. The default icon represents the first type with a lower edge in the second type's color.

## Milestone 7 release review

Campaign storage and export belong in lib/persistence. A committed local edit saves before the next browser interaction. If another tab has saved a different state since load, export the unsaved tab through Campaigns before reloading. This is an optimistic stale-write check, not collaborative editing.

InitiativeTracker coordinates campaign actions, history, reminders and presentation. Encounter ordering and identity remapping belong in lib/encounterOrder.ts, turn selection in lib/getNextTurnOptions.ts, and primary, volatile and environmental end-turn effects in lib/endTurnEffects.ts. The latter takes the chosen actor index explicitly. Add rule tests for an active and unaffected participant, health limits, timers and undo. Damage preview and application should continue to share lib/damageRules.ts. Keep transient inspection, selection and dialogs outside campaign saves. Catalog access belongs in lib/catalogClient.ts and packages/notion-sync.

Acceptance used isolated Chrome campaigns with 10 and 50 participants. One local production-build sample at each size measured resume at 56/67 ms and two roster selections at 72/66 ms. The prior localhost build measured 59/97 ms and 73/135 ms respectively. Different catalog warmth and the local species artwork make these directional observations. Cold two-target calculation took 3.5 s including catalog wait and UI automation. The subsequent sample took 151 ms. No repeatable startup improvement was established. Mocked warm Notion sync resolved both assigned move IDs with zero upstream title reads. Real-world sync latency and React render counts need longer profiling.

The desktop walkthrough covered campaign selection, preparation, combat, history, undo, stale-save recovery, reload, references and keyboard shortcuts. Reusable lineups and round recaps are deferred. Alternate initiative formats and custom environmental rules remain extension ideas.

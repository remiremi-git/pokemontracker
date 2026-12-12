# Live encounters

The campaign record owns the roster, HP, round, weather and history. The browser stores the existing versioned campaign document through `useCampaignPersistence`. The live view reads the same document as campaign import and export.

`EncounterWorkspace` owns inspection and move selection. Selecting a different participant or changing turns clears the local preview. Loaded move references come from the shared catalog client. Target selection and preview run locally. `damageRules` computes the result and the factors displayed for each target.

`InitiativeTracker` commits damage, recoil and the grouped history entry in the apply event. Confirming Next Turn applies end-of-turn effects and advances initiative. The final actor also triggers the round transition. Changes to those effects belong in the encounter logic.

`orderEncounter` maps saved positions to participant UIDs against the incoming roster, sorts by priority and effective speed, then writes positions in the resulting order. Ties retain their input order. A reserve substitution inherits the outgoing turn slot. Names are display labels, including when two participants share one.

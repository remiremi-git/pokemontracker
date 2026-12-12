export const primaryStatuses = {
  Burn: "Physical Attack is halved in the calculator. At the end of the affected Pokémon’s turn, it loses one eighth of its maximum HP, rounded down.",
  Frostbite: "Special Attack is halved in the calculator. At the end of the affected Pokémon’s turn, it loses one eighth of its maximum HP, rounded down.",
  Paralysis: "Effective Speed is halved for initiative, rounded down.",
  Poison: "At the end of the affected Pokémon’s turn, it loses one eighth of its maximum HP, rounded down.",
  Drowsy: "The damage calculator increases incoming damage by 50%.",
  "Badly Poisoned": "The poison counter increases at the end of the affected Pokémon’s turn. It loses one sixteenth of maximum HP per count, rounded down.",
};

export const volatileStatuses = {
  Confused: "The damage preview shows the combined damage to the selected targets so you can resolve confusion.",
  Cursed: "At the end of the affected Pokémon’s turn, it loses one quarter of its maximum HP, rounded down.",
  Embargoed: null,
  Flinched: null,
  Identified: null,
  Immobilized: null,
  Infatuated: null,
  Slowed: null,
  Trapped: null,
  Grabbed: null,
  Bleeding: "The calculator reminds you to subtract HP for PP spent.",
  Frightened: null,
  Weakened: "Outgoing move damage is halved before rounding. Ignore Status bypasses this penalty in the calculator.",
};

export const statusNotes = {...primaryStatuses,...volatileStatuses};
export type StatusName = keyof typeof statusNotes;

const aliases: Record<string,StatusName> = {
  burned:"Burn", burning:"Burn", confuse:"Confused", confusion:"Confused",
  curse:"Cursed", embargo:"Embargoed", flinch:"Flinched", identify:"Identified",
  immobilize:"Immobilized", infatuate:"Infatuated", paralyze:"Paralysis", paralyzed:"Paralysis",
  slow:"Slowed", trap:"Trapped", grab:"Grabbed", bleed:"Bleeding", frighten:"Frightened",
  weaken:"Weakened", "badly poison":"Badly Poisoned", "toxic":"Badly Poisoned",
};

export function resolveStatusName(label: string): StatusName | undefined {
  const name = label.trim().toLowerCase().replace(/\s+\d+$/, "");
  return (Object.keys(statusNotes) as StatusName[]).find(status => status.toLowerCase() === name) ?? aliases[name];
}

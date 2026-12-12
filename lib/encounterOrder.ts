type Participant = {
  uid: string;
  priority?: number;
  stageModifiers?: { Speed?: number };
  totalStats?: { Speed?: number };
  status?: { name?: string } | null;
};

type EncounterOrder<T extends Participant> = {
  combatants: T[];
  activeIndex: number;
  turnsTakenThisRound: number[];
  swappingCombatantIndex: number | null;
};

export function effectiveSpeed(mon: Participant) {
  const stage = mon.stageModifiers?.Speed ?? 0;
  const speed = Math.floor(Math.floor(mon.totalStats?.Speed ?? 0) * Math.max(2, 2 + stage) / Math.max(2, 2 - stage));
  return mon.status?.name === "Paralysis" ? Math.floor(speed / 2) : speed;
}

// Read positions against the original roster before sorting. Save positions in the
// resulting order so older clients can read and resume the same campaign.
export function orderEncounter<T extends Participant, S extends EncounterOrder<T>>(
  state: S, members: T[], replacement?: { from: string; to: string },
): S {
  const sorted = [...members].sort((a, b) =>
    (b.priority ?? 0) - (a.priority ?? 0) || effectiveSpeed(b) - effectiveSpeed(a));
  const positions = new Map(sorted.map((mon, index) => [mon.uid, index]));
  const resolve = (index: number) => {
    const id = state.combatants[index]?.uid;
    return positions.get(replacement && id === replacement.from ? replacement.to : id) ?? -1;
  };
  const swapping = resolve(state.swappingCombatantIndex ?? -1);
  return {
    ...state,
    combatants: sorted,
    activeIndex: resolve(state.activeIndex),
    turnsTakenThisRound: (state.turnsTakenThisRound ?? []).map(resolve).filter(index => index >= 0),
    swappingCombatantIndex: swapping < 0 ? null : swapping,
  };
}


import type { RosterRecord } from "../packages/notion-sync/src/roster";
import { normalizeNotionId } from "../packages/notion-sync/src/normalize";
import computeDerivedStats from "./computeDerivedStats";
import { applyNatureToBaseStats } from "./natureUtils";

const getNotionTextValue = (value?: unknown) =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

const getDefinedBaseStatOverrides = (baseStats?: any) => {
  const next: Record<string, number> = {};
  if (!baseStats || typeof baseStats !== "object") return next;

  for (const key of [
    "baseHP",
    "baseAttack",
    "baseDefense",
    "baseSpAttack",
    "baseSpDefense",
    "baseSpeed",
  ]) {
    const value = baseStats[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      next[key] = value;
    }
  }

  return next;
};

function computeTotalsForSync(mon: any, natureMap?: Map<string, any>) {
  const level = mon.level ?? 1;
  const rawBase = mon.baseStats ?? {};
  const baseStats = {
    baseHP: Number.isFinite(rawBase.baseHP) ? rawBase.baseHP : 10,
    baseAttack: Number.isFinite(rawBase.baseAttack) ? rawBase.baseAttack : 10,
    baseDefense: Number.isFinite(rawBase.baseDefense) ? rawBase.baseDefense : 10,
    baseSpAttack: Number.isFinite(rawBase.baseSpAttack) ? rawBase.baseSpAttack : 10,
    baseSpDefense: Number.isFinite(rawBase.baseSpDefense) ? rawBase.baseSpDefense : 10,
    baseSpeed: Number.isFinite(rawBase.baseSpeed) ? rawBase.baseSpeed : 10,
  };
  const adjustedBase = applyNatureToBaseStats(baseStats, mon.nature, natureMap);
  const derived = computeDerivedStats({ level, ...adjustedBase });
  const isBoss = !!mon.isBoss;
  const isMinion = !!mon.isMinion;

  let maxHP = derived.maxHP ?? 1;
  if (isBoss) maxHP *= 2;
  if (isMinion) maxHP *= 3;

  const priorHP = mon.totalStats?.HP ?? maxHP;
  const maxPP = level + 15;
  const priorPP = mon.totalStats?.PP ?? maxPP;

  return {
    ...derived,
    maxHP,
    HP: Math.min(priorHP, maxHP),
    maxPP,
    PP: Math.min(priorPP, maxPP),
  };
}

type RosterState = {
  combatants: any[];
  noncombatants: any[];
  trainers: Array<{ id: string; notionId?: string | null }>;
  round: number;
};

export function mergeNotionRoster<T extends RosterState>(
  state: T,
  records: RosterRecord[],
  lookupSpecies: (name: string) => { types?: string[]; height?: number; weight?: number } | undefined,
  getSpeciesName: (name?: string) => string | null,
  natureMap?: Map<string, any>,
): T {
  const combatants = [...state.combatants];
  const noncombatants = [...state.noncombatants];
  const trainerIds = new Map(state.trainers.filter((trainer) => trainer.notionId)
    .map((trainer) => [normalizeNotionId(trainer.notionId!), trainer.id]));
  type Slot = { roster: any[]; index: number };
  const slots = new Map<string, Slot[]>();
  const unlinked = new Map<string, Slot[]>();
  const nameKey = (trainerId: string, name?: string | null) => JSON.stringify([trainerId, name?.trim().toLowerCase()]);
  const append = (map: Map<string, Slot[]>, key: string, slot: Slot) => {
    const group = map.get(key);
    if (group) group.push(slot);
    else map.set(key, [slot]);
  };
  for (const roster of [noncombatants, combatants]) {
    roster.forEach((member, index) => {
      const id = member.notionId || (member.uid?.startsWith("notion:") && member.uid.slice(7));
      if (id) append(slots, normalizeNotionId(id), { roster, index });
      else if (member.name && member.trainerId) append(unlinked, nameKey(member.trainerId, member.name), { roster, index });
    });
  }

  const unique = new Map(records.map(record => [normalizeNotionId(record.notionId), record]));
  const nameCounts = new Map<string, number>();
  for (const record of unique.values()) {
    const trainerId = trainerIds.get(normalizeNotionId(record.trainerNotionId));
    if (!trainerId || !record.name) continue;
    const key = nameKey(trainerId, record.name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  function mergedMember(record: RosterRecord, trainerId: string, notionId: string, existing?: any) {
    const speciesName = getNotionTextValue(record.speciesName) ??
      getNotionTextValue(existing?.speciesName) ??
      getSpeciesName(record.name ?? undefined) ??
      getSpeciesName(existing?.name);
    const speciesKey = getSpeciesName(speciesName ?? undefined);
    const species = speciesKey ? lookupSpecies(speciesKey) : undefined;
    const merged = {
      ...existing,
      uid: existing?.uid ?? "notion:" + notionId,
      notionId: record.notionId,
      trainerId,
      name: record.name ?? existing?.name ?? speciesName ?? "Unnamed Pokémon",
      level: record.level ?? existing?.level,
      baseStats: {
        ...getDefinedBaseStatOverrides(existing?.baseStats),
        ...getDefinedBaseStatOverrides(record.baseStats),
      },
      ability: record.ability ?? existing?.ability ?? null,
      moves: record.moves,
      nature: record.nature ?? existing?.nature ?? null,
      speciesName,
      types: species?.types ?? existing?.types ?? [],
      height: species?.height ?? existing?.height,
      weight: species?.weight ?? existing?.weight,
    };
    const totalStats = state.round > 0 && existing?.totalStats
      ? existing.totalStats
      : computeTotalsForSync(merged, natureMap);
    return { ...merged, totalStats };
  }

  for (const [notionId, record] of unique) {
    const trainerId = trainerIds.get(normalizeNotionId(record.trainerNotionId));
    if (!trainerId || !notionId) continue;
    const key = nameKey(trainerId, record.name);
    const local = unlinked.get(key);
    const linked = slots.get(notionId) ?? [];
    const uniqueLocal = nameCounts.get(key) === 1 && local?.length === 1 ? local[0] : undefined;
    // Older syncs could create a linked reserve beside an existing unlinked combatant.
    // Keep both local UIDs and their individual encounter state when repairing that pair.
    const repairPair = linked.length === 1 && linked[0].roster === noncombatants && uniqueLocal?.roster === combatants;
    const matching = [...linked];
    if (uniqueLocal && (!linked.length || repairPair)) matching.push(uniqueLocal);
    if (matching.length) {
      for (const { roster, index } of matching) roster[index] = mergedMember(record, trainerId, notionId, roster[index]);
    } else {
      noncombatants.push(mergedMember(record, trainerId, notionId));
    }
  }
  return { ...state, combatants, noncombatants };
}

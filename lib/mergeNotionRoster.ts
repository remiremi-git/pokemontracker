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
  const slots = new Map<string, { roster: any[]; index: number }>();
  for (const roster of [noncombatants, combatants]) {
    roster.forEach((member, index) => {
      if (member.notionId) slots.set(normalizeNotionId(member.notionId), { roster, index });
    });
  }

  for (const record of records) {
    const trainerId = trainerIds.get(normalizeNotionId(record.trainerNotionId));
    const notionId = normalizeNotionId(record.notionId);
    if (!trainerId || !notionId) continue;
    const slot = slots.get(notionId);
    const existing = slot?.roster[slot.index];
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
    const member = { ...merged, totalStats };
    if (slot) {
      slot.roster[slot.index] = member;
    } else {
      slots.set(notionId, { roster: noncombatants, index: noncombatants.length });
      noncombatants.push(member);
    }
  }
  return { ...state, combatants, noncombatants };
}

import { calculateModifiedStat } from "./calculateModifiedStat";

export type WeatherType =
  | "None"
  | "Rain"
  | "Hail"
  | "Sandstorm"
  | "Fog"
  | "Harsh Sunlight"
  | "Strong Winds";



export type WeatherState = {
  type: WeatherType;
  turnsRemaining: number;
  isPermanent: boolean;
};

function getModifiedStat(
  base: number,
  stage: number,
  isCritical: boolean,
  isAttack: boolean,
  attackerStatus: string | null,
  statKey: string,
  ignoreStatus: boolean
): number {
  // Crit stage rules: ignore negative attack stages and positive defense stages
  if (isCritical) {
    if (isAttack && stage < 0) stage = 0;
    if (!isAttack && stage > 0) stage = 0;
  }

  let modified = calculateModifiedStat(base, stage);

  // Attacker status modifiers
  if (!ignoreStatus) {
    if (attackerStatus === "Burn" && isAttack && statKey === "Attack") modified *= 0.5;
    if (attackerStatus === "Frostbite" && isAttack && statKey === "SpecialAttack") modified *= 0.5;
  }

  return Math.floor(modified);
}

export const POKEMON_TYPES = [
  "Normal","Fire","Water","Electric","Grass","Ice","Fighting",
  "Poison","Ground","Flying","Psychic","Bug","Rock","Ghost",
  "Dragon","Dark","Steel","Shadow",
];

const TYPE_EFFECTIVENESS: Record<string, Record<string, number>> = {
  Normal: { Rock: 0.5, Ghost: 0, Steel: 0.5 },
  Fire: { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 2, Bug: 2, Rock: 0.5, Dragon: 0.5, Steel: 2 },
  Water: { Fire: 2, Water: 0.5, Grass: 0.5, Ground: 2, Rock: 2, Dragon: 0.5 },
  Electric: { Water: 2, Electric: 0.5, Grass: 0.5, Ground: 0, Flying: 2, Dragon: 0.5 },
  Grass: { Fire: 0.5, Water: 2, Grass: 0.5, Poison: 0.5, Ground: 2, Flying: 0.5, Bug: 0.5, Rock: 2, Dragon: 0.5, Steel: 0.5 },
  Ice: { Fire: 0.5, Water: 0.5, Ice: 0.5, Flying: 2, Ground: 2, Grass: 2, Dragon: 2, Steel: 0.5 },
  Fighting: { Normal: 2, Ice: 2, Rock: 2, Dark: 2, Steel: 2, Poison: 0.5, Flying: 0.5, Psychic: 0.5, Bug: 0.5, Ghost: 0 },
  Poison: { Grass: 2, Poison: 0.5, Ground: 0.5, Rock: 0.5, Ghost: 0.5, Steel: 0 },
  Ground: { Fire: 2, Electric: 2, Grass: 0.5, Poison: 2, Rock: 2, Bug: 0.5, Flying: 0, Steel: 2 },
  Flying: { Electric: 0.5, Fighting: 2, Bug: 2, Grass: 2, Rock: 0.5, Steel: 0.5 },
  Psychic: { Fighting: 2, Poison: 2, Psychic: 0.5, Dark: 0, Steel: 0.5 },
  Bug: { Fire: 0.5, Grass: 2, Fighting: 0.5, Poison: 0.5, Flying: 0.5, Psychic: 2, Ghost: 0.5, Dark: 2, Steel: 0.5 },
  Rock: { Fire: 2, Ice: 2, Fighting: 0.5, Ground: 0.5, Flying: 2, Bug: 2, Steel: 0.5 },
  Ghost: { Normal: 0, Psychic: 2, Ghost: 2, Dark: 0.5 },
  Dragon: { Dragon: 2, Steel: 0.5 },
  Dark: { Fighting: 0.5, Psychic: 2, Ghost: 2, Dark: 0.5 },
  Steel: { Fire: 0.5, Water: 0.5, Electric: 0.5, Ice: 2, Rock: 2, Steel: 0.5 },
};

export function normalizeWeather(weather?: WeatherState): WeatherState {
  if (!weather) return { type: "None", turnsRemaining: 0, isPermanent: false };
  if (!weather.type) return { type: "None", turnsRemaining: 0, isPermanent: false };
  return weather;
}

export function getTypeEffectiveness(moveType: string, defenderTypes: string[], weather?: WeatherState): number {
  if (moveType === "Shadow") return 1;
  const w = normalizeWeather(weather);

  let eff = 1;
  defenderTypes.forEach((t) => {
    // ✅ Strong Winds: Electric/Ice/Rock are neutral vs Flying (ignore Flying multiplier only)
    if (
      w.type === "Strong Winds" &&
      t === "Flying" &&
      (moveType === "Electric" || moveType === "Ice" || moveType === "Rock")
    ) {
      eff *= 1;
      return;
    }

    eff *= TYPE_EFFECTIVENESS[moveType]?.[t] ?? 1;
  });

  return eff;
}

export function getWeatherDamageMultiplier(weather: WeatherState, moveType: string): { mult: number; note?: string } {
  if (weather.type === "Rain") {
    if (moveType === "Water") return { mult: 1.5, note: "Rain boosted Water" };
    if (moveType === "Fire") return { mult: 0.5, note: "Rain weakened Fire" };
  }

  if (weather.type === "Harsh Sunlight") {
    if (moveType === "Fire") return { mult: 1.5, note: "Sun boosted Fire" };
    if (moveType === "Water") return { mult: 0.5, note: "Sun weakened Water" };
  }

  return { mult: 1 };
}

export function getWeatherSpDefMultiplier(weather: WeatherState, defenderTypes: string[], isPhysical: boolean): { mult: number; note?: string } {
  if (isPhysical) return { mult: 1 };

  if (weather.type === "Hail") {
    if (Array.isArray(defenderTypes) && defenderTypes.includes("Ice")) {
      return { mult: 1.5, note: "Hail boosted Ice Sp. Def" };
    }
  }

  if (weather.type === "Sandstorm") {
    if (Array.isArray(defenderTypes) && defenderTypes.includes("Rock")) {
      return { mult: 1.5, note: "Sandstorm boosted Rock Sp. Def" };
    }
  }

  return { mult: 1 };
}

export function isDrowsy(defender: any): boolean {
  if (defender?.status?.name === "Drowsy") return true;
  if (!Array.isArray(defender?.secondaryStatuses)) return false;
  return defender.secondaryStatuses.some((s: any) => s?.name === "Drowsy");
}

export function hasStatus(mon: any, statusName: string): boolean {
  if (mon?.status?.name === statusName) return true;
  if (!Array.isArray(mon?.secondaryStatuses)) return false;
  return mon.secondaryStatuses.some((s: any) => s?.name === statusName);
}

type DamageOptions = {
  attackStat: string;
  defenseStat: string;
  moveType: string;
  crit: boolean;
  ignoreStatus: boolean;
  isPhysical: boolean;
  movePower: number;
  weather: WeatherState;
  stabMultiplier: number;
  overrideEffectivity: string;
  effectivityScaling: string;
};

export function explainDamage(attacker: any, defender: any, options: DamageOptions) {
  const {
    attackStat: statKey, defenseStat: defKey, moveType: moveTypeInner, crit,
    ignoreStatus, isPhysical, movePower, weather: activeWeather,
    stabMultiplier, overrideEffectivity, effectivityScaling,
  } = options;

  const baseA = attacker?.totalStats?.[statKey] ?? 1;
  const baseD = defender?.totalStats?.[defKey] ?? 1;

  const stageA = attacker?.stageModifiers?.[statKey] ?? 0;
  const stageD = defender?.stageModifiers?.[defKey] ?? 0;

  const attackerStatus = attacker?.status?.name ?? null;


  const A = getModifiedStat(baseA, stageA, crit, true, attackerStatus, statKey, ignoreStatus);

  let D = getModifiedStat(baseD, stageD, crit, false, null, defKey, false);

  // ✅ Weather defensive boosts (Special Defense only)
  const spDefWeather = getWeatherSpDefMultiplier(activeWeather, defender?.types ?? [], isPhysical);
  D = Math.max(1, Math.floor(D * spDefWeather.mult));

  const level = attacker?.level ?? 1;

  const base = (((2 * (level / 5) + 2) * movePower * A) / (50 * D)) + 2;

  // STAB
  const stabApplied = Array.isArray(attacker?.types) && attacker.types.includes(moveTypeInner);
  const stab = stabApplied ? stabMultiplier : 1;

  // ✅ Weather offensive boost/nerf (Rain/Sun)
  const weatherOff = getWeatherDamageMultiplier(activeWeather, moveTypeInner);

  // Effectiveness + scaling
  let eff: number;
  if (overrideEffectivity !== "Auto") {
    const overrideMap: Record<string, number> = {
      Immune: 0,
      QuadIneffective: 0.25,
      Ineffective: 0.5,
      Normal: 1,
      Super: 2,
      Quad: 4,
    };
    eff = overrideMap[overrideEffectivity] ?? 1;
  } else {
    eff = getTypeEffectiveness(moveTypeInner, defender?.types ?? [], activeWeather);
  }

  if (effectivityScaling === "Weak") {
    if (eff === 2) eff = 1.5;
    else if (eff === 0.5) eff = 0.75;
  }
  const critical = crit ? 2 : 1;
  const drowsy = isDrowsy(defender) ? 1.5 : 1;
  const weakened = !ignoreStatus && hasStatus(attacker, "Weakened") ? 0.5 : 1;
  const raw = base * stab * weatherOff.mult * eff * critical * drowsy * weakened;
  return {
    damage: eff === 0 ? 0 : Math.max(1, Math.round(raw)),
    base, attack: A, defense: D, stab, weather: weatherOff.mult, effectiveness: eff, critical, drowsy, weakened,
  };
}

export function calculateDamage(attacker: any, defender: any, options: DamageOptions) {
  return explainDamage(attacker, defender, options).damage;
}

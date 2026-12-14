import { ReferenceButton } from "../references/ReferenceNavigation";
import { CombatantReferences } from "../references/ReferenceContent";
import { AbilityAtAction } from "@/components/AbilityNotice";
import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConsoleDialog, DialogHeading } from "./ConsoleDialog";

import {
  explainDamage, getWeatherDamageMultiplier, getWeatherSpDefMultiplier,
  hasStatus, isDrowsy, normalizeWeather, POKEMON_TYPES, type WeatherState,
} from "@/lib/damageRules";
export type { WeatherState, WeatherType } from "@/lib/damageRules";

interface DamageCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  combatants: any[];
  applyDamage: (damageResults: { index: number; damage: number }[]) => void;
  stabMultiplier: number;
  effectivityScaling: string;
  onFlashDamage: (indices: number[]) => void;
  moveName?: string;
  defaultAttackerName?: string | null;
  defaultMoveType?: string | null;
  defaultMoveCategory?: string | null;
  embedded?: boolean;
  compact?: boolean;
  defaultAttackerId?: string | null;

  // ✅ NEW (optional so other callers don’t break)
  weather?: WeatherState;
  onLogHistory?: (entry: { title: string; lines: string[] }) => void;
}

function getWeatherDisplay(weather: WeatherState): string {
  if (weather.type === "None") return "None";
  if (weather.isPermanent) return `${weather.type} (Permanent)`;
  return `${weather.type} (${weather.turnsRemaining} turn${weather.turnsRemaining === 1 ? "" : "s"} left)`;
}

function getWeatherEndTurnReminder(weather: WeatherState): string | null {
  if (weather.type === "Hail") {
    return "Hail: Non-Ice Pokémon take 1/16 max HP at end of their turn.";
  }
  if (weather.type === "Sandstorm") {
    return "Sandstorm: Non-Rock/Ground/Steel Pokémon take 1/16 max HP at end of their turn.";
  }
  return null;
}

function getEffectivenessLabel(eff: number): string {
  if (eff === 4) return "4x effective";
  if (eff > 1) return "Super effective";
  if (eff === 0.25) return "4x ineffective";
  if (eff < 1 && eff > 0) return "Not very effective";
  if (eff === 0) return "No effect";
  return "";
}

function getEffectivenessBanner(eff: number, defenderName?: string): string {
  if (eff === 4) return "It's 4x effective!";
  if (eff > 1) return "It's super effective!";
  if (eff === 0.25) return "It's 4x ineffective...";
  if (eff < 1 && eff > 0) return "It's not very effective...";
  if (eff === 0) return `It didn't affect ${defenderName ?? "the target"}!`;
  return "";
}

const STAT_LABELS: Record<string, string> = {
  Attack: "Attack",
  Defense: "Defense",
  SpecialAttack: "Sp. Atk",
  SpecialDefense: "Sp. Def",
  Accuracy: "Accuracy",
  Evasion: "Evasion",
};

function formatStageValue(stage: number): string {
  return stage > 0 ? `+${stage}` : `${stage}`;
}

function getStageClass(stage: number): string {
  if (stage > 0) return "border-green-400/50 bg-green-500/10 text-green-200";
  if (stage < 0) return "border-red-400/50 bg-red-500/10 text-red-200";
  return "border-gray-500 bg-gray-700 text-gray-200";
}

export default function DamageCalculatorModal({
  isOpen,
  onClose,
  combatants,
  applyDamage,
  stabMultiplier,
  effectivityScaling,
  onFlashDamage,
  moveName,
  defaultAttackerName = null,
  defaultMoveType,
  defaultMoveCategory = null,
  embedded = false,
  compact = false,
  defaultAttackerId,
  weather,
  onLogHistory,
}: DamageCalculatorModalProps) {
  const safeCombatants = Array.isArray(combatants) ? combatants : [];
  const activeWeather = useMemo(() => normalizeWeather(weather), [weather]);

  const initialAttacker = defaultAttackerId ?? safeCombatants.find(c => c.name === defaultAttackerName)?.uid ?? null;
  const [attackerId, setAttackerId] = useState<string | null>(initialAttacker);
  const [defenders, setDefenders] = useState<string[]>([]);
  const attackerPosition = safeCombatants.findIndex(c => c.uid === attackerId);
  const attackerIndex = attackerPosition >= 0 ? attackerPosition : null;
  const defenderIndices = safeCombatants.flatMap((c, i) => c.uid !== attackerId && defenders.includes(c.uid) ? [i] : []);
  const [movePower, setMovePower] = useState(50);
  const [isPhysical, setIsPhysical] = useState(true);
  const [moveType, setMoveType] = useState<string>("Normal");
  const [isCritical, setIsCritical] = useState(false);
  const [effectiveAtkStat, setEffectiveAtkStat] = useState<"Auto" | "Attack" | "SpecialAttack">("Auto");
  const [effectiveDefStat, setEffectiveDefStat] = useState<"Auto" | "Defense" | "SpecialDefense">("Auto");
  const [ignoreStatus, setIgnoreStatus] = useState(false);
  const [overrideEffectivity, setOverrideEffectivity] = useState<
    "Auto" | "Immune" | "QuadIneffective" | "Ineffective" | "Normal" | "Super" | "Quad"
  >("Auto");

  const [isRecoil, setIsRecoil] = useState(false);
  const [minionMultipliers, setMinionMultipliers] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isOpen) return;

    setDefenders([]);
    setMovePower(50);
    setIsPhysical(
      typeof defaultMoveCategory === "string" &&
        defaultMoveCategory.trim().toLowerCase() === "special"
        ? false
        : true
    );
    setMoveType(
      typeof defaultMoveType === "string" && defaultMoveType.trim()
        ? defaultMoveType
        : "Normal"
    );
    setIsCritical(false);
    setIsRecoil(false);
    setMinionMultipliers({});
    setEffectiveAtkStat("Auto");
    setEffectiveDefStat("Auto");
    setIgnoreStatus(false);
    setOverrideEffectivity("Auto");

    setAttackerId(initialAttacker);
  }, [isOpen, initialAttacker, defaultMoveCategory, defaultMoveType]);

  if (!isOpen) return null;

  function getDamageStatKeys() {
    const baseAtkKey = isPhysical ? "Attack" : "SpecialAttack";
    const baseDefKey = isPhysical ? "Defense" : "SpecialDefense";
    return {
      attackStat: effectiveAtkStat === "Auto" ? baseAtkKey : effectiveAtkStat,
      defenseStat: effectiveDefStat === "Auto" ? baseDefKey : effectiveDefStat,
    };
  }

  function getStageEntries(defender: any) {
    if (!attacker && !defender) return [];

    const { attackStat, defenseStat } = getDamageStatKeys();
    const entries: { key: string; label: string; stage: number; ignored?: boolean }[] = [];

    const attackerName = attacker?.name ?? "Attacker";
    const defenderName = defender?.name ?? "Defender";
    const attackStage = attacker?.stageModifiers?.[attackStat] ?? 0;
    const defenseStage = defender?.stageModifiers?.[defenseStat] ?? 0;
    const accuracyStage = attacker?.stageModifiers?.Accuracy ?? 0;
    const evasionStage = defender?.stageModifiers?.Evasion ?? 0;

    if (attackStage !== 0) {
      entries.push({
        key: "attack",
        label: `${attackerName} ${STAT_LABELS[attackStat] ?? attackStat}`,
        stage: attackStage,
        ignored: isCritical && attackStage < 0,
      });
    }

    if (defenseStage !== 0) {
      entries.push({
        key: "defense",
        label: `${defenderName} ${STAT_LABELS[defenseStat] ?? defenseStat}`,
        stage: defenseStage,
        ignored: isCritical && defenseStage > 0,
      });
    }

    if (accuracyStage !== 0) {
      entries.push({
        key: "accuracy",
        label: `${attackerName} Accuracy`,
        stage: accuracyStage,
      });
    }

    if (evasionStage !== 0) {
      entries.push({
        key: "evasion",
        label: `${defenderName} Evasion`,
        stage: evasionStage,
      });
    }

    return entries;
  }

  function formatHpChange(mon: any, damage: number) {
    const currentHP = Math.max(0, Math.round(mon?.totalStats?.HP ?? 0));
    const nextHP = Math.max(0, currentHP - Math.max(0, Math.round(damage || 0)));
    return `${currentHP} -> ${nextHP}`;
  }

  const attacker = attackerIndex !== null ? safeCombatants[attackerIndex] : null;
  const attackerIsConfused = hasStatus(attacker, "Confused");
  const attackerIsBleeding = hasStatus(attacker, "Bleeding");

  const damageResults = defenderIndices.map((index) => {
    const defender = safeCombatants[index];
    if (!attacker || !defender) return { index, damage: 0 };
    const calculation = explainDamage(attacker, defender, {
      ...getDamageStatKeys(),
      moveType, crit: isCritical, ignoreStatus, isPhysical, movePower,
      weather: activeWeather, stabMultiplier, overrideEffectivity, effectivityScaling,
    });
    const multiplier =
      defender?.isMinion && Number.isFinite(minionMultipliers[defender.uid])
        ? Math.max(1, Math.round(minionMultipliers[defender.uid]))
        : 1;
    return {
      index,
      damage: calculation.damage * multiplier,
      calculation,
      multiplier,
    };
  });

  // ✅ Recoil = 1/3 of TOTAL damage dealt to defenders
  const totalDamageDealt = damageResults.reduce((sum, r) => sum + (r.damage || 0), 0);
  const recoilDamage =
    isRecoil && attackerIndex !== null && damageResults.length > 0
      ? Math.max(1, Math.round(totalDamageDealt / 3))
      : 0;


  const weatherReminder = getWeatherEndTurnReminder(activeWeather);

  function formatHistoryLines() {
    const lines: string[] = [];
    const attackerName = attacker?.name ?? "Attacker";
    const moveName = `${moveType} ${isPhysical ? "Physical" : "Special"} (Power ${movePower})`;

    lines.push(`Attacker: ${attackerName}`);
    lines.push(`Move: ${moveName}`);

    if (attackerIsConfused) {
      lines.push(`Confused: ${attackerName} is confused.`);
    }
    if (attackerIsBleeding) {
      lines.push("Bleeding - Subtract HP for PP Spent");
    }
    if (damageResults.some(({ index }) => isDrowsy(safeCombatants[index]))) {
      lines.push("Drowsy: Defenders take +50% damage.");
    }
    if (weatherReminder) {
      lines.push(weatherReminder);
    }

    for (const { index, damage, multiplier, calculation } of damageResults) {
      const defender = safeCombatants[index];
      const defenderName = defender?.name ?? `#${index + 1}`;
      const eff = calculation?.effectiveness ?? 1;

      const effMsg = getEffectivenessLabel(eff);

      const tags: string[] = [];
      if (effMsg) tags.push(effMsg);
      if (attacker && Array.isArray(attacker.types) && attacker.types.includes(moveType)) {
        tags.push("STAB");
      }
      if (isDrowsy(defender)) tags.push("Drowsy +50%");
      if (defender?.isMinion && multiplier && multiplier > 1) {
        tags.push(`${multiplier}x minion`);
      }

      const tagText = tags.length > 0 ? ` (${tags.join(", ")})` : "";
      lines.push(`${defenderName} takes ${damage} damage (${formatHpChange(defender, damage)})${tagText}.`);

      const stageEntries = getStageEntries(defender);
      if (stageEntries.length > 0) {
        lines.push(
          `Stage modifiers: ${stageEntries
            .map((entry) => `${entry.label} ${formatStageValue(entry.stage)}${entry.ignored ? " ignored by crit" : ""}`)
            .join(", ")}.`
        );
      }
    }

    if (isRecoil && attackerIndex !== null && damageResults.length > 0) {
      lines.push(`${attackerName} takes ${recoilDamage} recoil (1/3 of ${totalDamageDealt}).`);
    }

    return lines;
  }

  const controls = (
    <div
      className={`${compact ? "compact-calc" : ""} damage-form bg-gray-900 text-white border border-gray-500 rounded p-4 max-h-[85vh] overflow-hidden`}
    >
      <div className="overflow-y-auto pr-2 max-h-[calc(85vh-2rem)]">
        {/* Attacker */}
        {<div className="mb-2">
          <label className="block mb-1">Attacker:</label>
          <Select
            value={attackerId ?? ""}
            onValueChange={id => { setAttackerId(id); setDefenders(prev => prev.filter(target => target !== id)); }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select Attacker" />
            </SelectTrigger>
            <SelectContent>
              {safeCombatants.map((mon, idx) => {
                const name = mon?.name ?? `#${idx + 1}`;
                const ability = mon?.ability ? ` (${mon.ability})` : "";
                const item = mon?.item ? ` [${mon.item}]` : "";
                return (
                  <SelectItem key={mon.uid} value={mon.uid}>
                    {`${name}${ability}${item}`}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>}

        {/* Defenders */}
        <div className="mb-2">
          <label className="block mb-1">Defenders:</label>
          <div className="targets bg-gray-800 p-2 rounded-md max-h-40 overflow-y-auto">
            {safeCombatants.map((mon, idx) => {
              if (attackerIndex !== null && idx === attackerIndex) return null;

              return (
                <label key={mon.uid} className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    className="form-checkbox h-4 w-4"
                    checked={defenderIndices.includes(idx)}
                    onChange={() => {
                      setDefenders(prev => prev.includes(mon.uid) ? prev.filter(id => id !== mon.uid) : [...prev, mon.uid]);
                    }}
                  />
                  <span>
                    {mon?.name ?? `#${idx + 1}`}
                    {safeCombatants.some(other => other.uid !== mon.uid && other.name === mon.name) && " · Slot " + (idx + 1)}
                    {mon?.ability ? ` (${mon.ability})` : ""}
                    {mon?.item ? ` [${mon.item}]` : ""}
                  </span>
                  {mon?.isMinion && defenderIndices.includes(idx) && (
                    <span className="ml-auto flex items-center gap-2 text-xs text-gray-300">
                      <span>Minion Multiplier</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className="w-16 text-center border rounded bg-gray-700 text-white"
                        value={minionMultipliers[mon.uid] ?? 1}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          const safeValue = Number.isFinite(parsed) ? Math.max(1, parsed) : 1;
                          setMinionMultipliers((prev) => ({ ...prev, [mon.uid]: safeValue }));
                        }}
                      />
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <details open className="mb-2">
          <summary className={compact ? "cursor-pointer py-1" : "hidden"}>Damage options · Power {movePower} · {isPhysical ? "Physical" : "Special"}</summary>
        {/* Move Power */}
        <div className="mb-2">
          <label className="block mb-1">Move Power:</label>
          <input
            type="number"
            className="w-full text-center bg-gray-700 border rounded p-1"
            value={movePower}
            min={1}
            max={250}
            onChange={(e) =>
              setMovePower(Math.max(1, Math.min(250, parseInt(e.target.value, 10) || 1)))
            }
          />
        </div>

        {/* Category */}
        <div className="mb-2 flex justify-between items-center">
          <label>Category:</label>
          <Button onClick={() => setIsPhysical(!isPhysical)} className="bg-blue-500 hover:bg-blue-600">
            {isPhysical ? "Physical" : "Special"}
          </Button>
        </div>

        {/* Move Type */}
        <div className="mb-2">
          <label className="block mb-1">Move Type:</label>
          <Select value={moveType} onValueChange={(val) => setMoveType(val)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select Move Type" />
            </SelectTrigger>
            <SelectContent>
              {POKEMON_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Crit */}
        <div className="mb-4">
          <label className="inline-flex items-center space-x-2">
            <input
              type="checkbox"
              className="form-checkbox"
              checked={isCritical}
              onChange={() => setIsCritical(!isCritical)}
            />
            <span>Critical Hit (2×, ignore bad stage changes)</span>
          </label>
        </div>

        {/* Recoil */}
        <div className="mb-4">
          <label className="inline-flex items-center space-x-2">
            <input
              type="checkbox"
              className="form-checkbox"
              checked={isRecoil}
              onChange={() => setIsRecoil(!isRecoil)}
            />
            <span>Recoil (attacker takes 1/3 of total damage dealt)</span>
          </label>
        </div>

        {/* Advanced Settings */}
        <details className="mb-4 bg-gray-800 border border-gray-700 rounded p-3">
          <summary className="cursor-pointer text-sm font-semibold text-gray-200">
            Advanced Settings
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <label className="text-gray-200">Effective Attacker Stat</label>
              <select
                className="bg-gray-700 text-white rounded px-2 py-1"
                value={effectiveAtkStat}
                onChange={(e) => setEffectiveAtkStat(e.target.value as any)}
              >
                <option value="Auto">Auto</option>
                <option value="Attack">Attack</option>
                <option value="SpecialAttack">Special Attack</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="text-gray-200">Effective Defender Stat</label>
              <select
                className="bg-gray-700 text-white rounded px-2 py-1"
                value={effectiveDefStat}
                onChange={(e) => setEffectiveDefStat(e.target.value as any)}
              >
                <option value="Auto">Auto</option>
                <option value="Defense">Defense</option>
                <option value="SpecialDefense">Special Defense</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-gray-200">
              <input
                type="checkbox"
                className="form-checkbox"
                checked={ignoreStatus}
                onChange={() => setIgnoreStatus(!ignoreStatus)}
              />
              Ignore outgoing status penalties (Burn, Frostbite, Weakened)
            </label>

            <div className="flex items-center justify-between gap-3">
              <label className="text-gray-200">Override Type Effectivity</label>
              <select
                className="bg-gray-700 text-white rounded px-2 py-1"
                value={overrideEffectivity}
                onChange={(e) => setOverrideEffectivity(e.target.value as any)}
              >
                <option value="Auto">Auto</option>
                <option value="Quad">Quad Effective</option>
                <option value="Super">Super Effective</option>
                <option value="Normal">Normal</option>
                <option value="Ineffective">Ineffective</option>
                <option value="QuadIneffective">Quad Ineffective</option>
                <option value="Immune">Immune</option>
              </select>
            </div>
          </div>
        </details>

        </details>
        {/* Preview */}
        <AbilityAtAction holder={attacker ?? undefined} categories={["On Move"]}/>
        {defenderIndices.map(i => <AbilityAtAction key={safeCombatants[i].uid} holder={safeCombatants[i]} categories={["On Hit"]}/>)}
        {attacker && safeCombatants.map(mon => <AbilityAtAction key={mon.uid} holder={mon} categories={["Trigger"]}/>)}
        {damageResults.length > 0 && (
          <div className="mt-4 bg-gray-800 p-2 rounded">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-md font-bold">Damage Preview</h3>
              {moveName && <ReferenceButton kind="move" name={moveName}/>}
              <span className="text-xs text-gray-300">Weather: {getWeatherDisplay(activeWeather)}</span>
            </div>

            {attacker && <CombatantReferences member={attacker}/>}
            {weatherReminder && (
              <p className="text-xs text-gray-300 mb-2">{weatherReminder}</p>
            )}

            {attackerIsConfused && (
              <div className="mb-2 rounded border border-yellow-400/60 bg-yellow-500/10 px-2 py-1 text-yellow-200 text-sm">
                Confused: {attacker?.name ?? "Attacker"} is confused. Total damage to defenders:{" "}
                <span className="font-semibold text-yellow-100">{totalDamageDealt}</span>.
              </div>
            )}

            {attackerIsBleeding && (
              <div className="mb-2 rounded border border-red-400/60 bg-red-500/10 px-2 py-1 text-red-200 text-sm">
                Bleeding - Subtract HP for PP Spent
              </div>
            )}

            {damageResults.some(({ index }) => isDrowsy(safeCombatants[index])) && (
              <div className="mb-2 rounded border border-pink-400/60 bg-pink-500/10 px-2 py-1 text-pink-200 text-sm">
                Drowsy: Defenders take +50% damage.
              </div>
            )}

            {damageResults.map(({ index, damage, multiplier, calculation }) => {
              const defender = safeCombatants[index];

              const eff = calculation?.effectiveness ?? 1;

              const stabApplied =
                attacker && Array.isArray(attacker.types) && attacker.types.includes(moveType);
              const attackerStatus = attacker?.status?.name ?? null;

              const effMsg = getEffectivenessBanner(eff, defender?.name);

              const weatherOff = getWeatherDamageMultiplier(activeWeather, moveType);
              const spDefWeather = getWeatherSpDefMultiplier(activeWeather, defender?.types ?? [], isPhysical);

              const weatherTags: string[] = [];
              if (weatherOff.note) weatherTags.push(weatherOff.note);
              if (spDefWeather.note) weatherTags.push(spDefWeather.note);

              if (
                activeWeather.type === "Strong Winds" &&
                (moveType === "Electric" || moveType === "Ice" || moveType === "Rock") &&
                Array.isArray(defender?.types) &&
                defender.types.includes("Flying")
              ) {
                weatherTags.push("Strong Winds made Flying neutral");
              }

              const stageEntries = getStageEntries(defender);

              return (
                <div key={index} className="mb-3 last:mb-1">
                  <p className="mb-1">
                  {defender?.name} takes{" "}
                  <span className="text-red-400 font-bold">{damage}</span> damage{" "}
                  <span className="text-gray-300">({formatHpChange(defender, damage)})</span>.{" "}
                  {effMsg && <span className="text-yellow-400 ml-1">{effMsg}</span>}
                  {stabApplied && <span className="text-blue-400 ml-1">(STAB)</span>}
                  {!ignoreStatus && attackerStatus === "Burn" && getDamageStatKeys().attackStat === "Attack" && (
                    <span className="text-orange-400 ml-1">(Burned – Attack halved)</span>
                  )}
                  {!ignoreStatus && attackerStatus === "Frostbite" && getDamageStatKeys().attackStat === "SpecialAttack" && (
                    <span className="text-cyan-300 ml-1">(Frostbitten – Sp. Atk halved)</span>
                  )}
                  {calculation?.weakened === 0.5 && <span className="text-orange-300 ml-1">(Weakened · half outgoing damage)</span>}
                  {isDrowsy(defender) && (
                    <span className="text-pink-400 ml-1">(Drowsy – +50% damage)</span>
                  )}
                  {defender?.isMinion && multiplier && multiplier > 1 && (
                    <span className="text-yellow-300 ml-1">({multiplier}x minion)</span>
                  )}
                  {weatherTags.length > 0 && (
                    <span className="text-emerald-300 ml-1">
                      ({weatherTags.join(", ")})
                    </span>
                  )}
                  </p>
                  {defender && <CombatantReferences member={defender}/>}
                  {calculation && <details className="calc-explanation">
                    <summary>Calculation for {defender.name}</summary>
                    <p>Power {movePower} · Attack {calculation.attack} · Defense {calculation.defense}</p>
                    <p>Base {Number(calculation.base.toFixed(2))} × STAB {calculation.stab} × Weather {calculation.weather}
                      {" × Type "}{calculation.effectiveness} × Critical {calculation.critical} × Drowsy {calculation.drowsy}{calculation.weakened === 0.5 && " × Weakened 0.5"}</p>
                    <p>Rounded damage {calculation.damage}{(multiplier ?? 1) > 1 && " × Minion " + multiplier} = {damage} HP</p>
                  </details>}
                  {stageEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {stageEntries.map((entry) => (
                        <span
                          key={entry.key}
                          className={`rounded border px-1.5 py-0.5 ${getStageClass(entry.stage)}`}
                        >
                          {entry.label} {formatStageValue(entry.stage)}
                          {entry.ignored ? " (ignored by crit)" : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Recoil preview line */}
            {isRecoil && attackerIndex !== null && (
              <p className="mt-2">
                {safeCombatants[attackerIndex]?.name} takes{" "}
                <span className="text-red-400 font-bold">{recoilDamage}</span> recoil damage{" "}
                <span className="text-gray-300">(1/3 of {totalDamageDealt} total)</span>.
              </p>
            )}
          </div>
        )}

        {/* Buttons */}
        <div className="damage-actions mt-4 flex justify-between">
          <Button
            onClick={() => {
              const resultsToApply = [...damageResults];

              // Apply recoil to the attacker
              if (isRecoil && attackerIndex !== null && damageResults.length > 0) {
                resultsToApply.push({ index: attackerIndex, damage: recoilDamage });
              }

              if (attackerIndex === null || !damageResults.length) return;
              applyDamage(resultsToApply);
              setDefenders([]);
              onFlashDamage(resultsToApply.map((r) => r.index));
              if (onLogHistory && damageResults.length > 0) {
                onLogHistory({
                  title: "Damage Calculator",
                  lines: formatHistoryLines(),
                });
              }
            }}
            disabled={attackerIndex === null || !damageResults.length}
            className="bg-red-500 hover:bg-red-600"
          >
            Apply Damage
          </Button>
          <Button onClick={onClose} variant="secondary">
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
  return embedded ? controls : <ConsoleDialog title="Damage Calculator" kind="damage" size="medium" onClose={onClose}>
    <DialogHeading>Damage Calculator</DialogHeading>{controls}
  </ConsoleDialog>;
}

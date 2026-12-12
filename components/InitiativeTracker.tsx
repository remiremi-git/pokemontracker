"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { orderEncounter } from "@/lib/encounterOrder";
import EncounterWorkspace from "./EncounterWorkspace";
import CombatantsTable from "@/components/tables/combatantstable";
import RemoveCombatantModal from "@/components/modals/RemoveCombatantModal";
import PriorityModal from "./modals/PriorityModal";
import NextTurnOverrideModal from "./modals/NextTurnOverrideModal";
import { getNextTurnOptions } from "@/lib/getNextTurnOptions";
import EditCombatantModal from "@/components/modals/EditCombatantModal";
import StatStageModifierModal from "@/components/modals/StatStageModifierModal";
import DirectDamageModal from "@/components/modals/DirectDamageModal";
import DamageCalculatorModal from "@/components/modals/DamageCalculatorModal";
import SettingsModal from "./modals/SettingsModal";
import NoncombatantDrawer from "./tables/noncombatantsdrawer";
import SecondaryStatusModal from "./modals/SecondaryStatusModal";
import AbilityDetailsModal from "@/components/modals/AbilityDetailsModal";
import { useAbilityDetails } from "@/lib/useAbilityDetails";
import HistoryModal, { HistoryEntry } from "@/components/modals/HistoryModal";
import AddTrainerModal from "@/components/modals/AddTrainerModal";

// ✅ NEW: Weather UI uses Select
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ✅ NEW: persistence + campaigns
import { useCampaignPersistence } from "@/lib/persistence/useCampaignPersistence";
import CampaignPickerModal from "@/components/CampaignPickerModal";
import POKEMON_DATA from "@/data/pokemon_stats_genV.json";
import { buildNatureMap } from "@/lib/natureUtils";
import { mergeNotionRoster } from "@/lib/mergeNotionRoster";
import { normalizeNotionId } from "../packages/notion-sync/src/normalize";
import { readRosterSync } from "@/lib/readRosterSync";

type Trainer = {
  id: string;
  name: string;
  color?: string;
  notionId?: string | null;
};

type DrawerState = "closed" | "preview" | "full";

// ✅ NEW: Weather
export type WeatherType =
  | "None"
  | "Rain"
  | "Hail"
  | "Sandstorm"
  | "Fog"
  | "Harsh Sunlight"
  | "Strong Winds";


  const DEFAULT_WEATHER: WeatherState = {
    type: "None",
    turnsRemaining: 0,
    isPermanent: false,
  };
  

export type WeatherState = {
  type: WeatherType;
  turnsRemaining: number;
  isPermanent: boolean;
};

type AppState = {
  // battle core
  combatants: any[];
  noncombatants: any[];
  trainers: Trainer[];
  historyEntries: HistoryEntry[];

  activeIndex: number;
  round: number;

  drawerState: DrawerState;

  turnsTakenThisRound: number[];
  swappingCombatantIndex: number | null;

  // settings that should persist
  stabMultiplier: number;
  effectivityScaling: string;

  // ✅ NEW: weather that should persist
  weather: WeatherState;
};

const WEATHER_TYPES: WeatherType[] = [
  "None",
  "Rain",
  "Harsh Sunlight",
  "Hail",
  "Sandstorm",
  "Fog",
  "Strong Winds",
];

export default function InitiativeTracker() {
  // ✅ NEW: single persisted state object
  const initialState: AppState = useMemo(
    () => ({
      combatants: [],
      noncombatants: [],
      trainers: [
        {
          id: "351cd294-66e3-4a37-9f11-73441e9ef2ff",
          name: "Wild Pokemon",
          color: undefined,
        },
      ],
      historyEntries: [],
      activeIndex: -1,
      round: 0,
      drawerState: "closed",
      turnsTakenThisRound: [],
      swappingCombatantIndex: null,

      stabMultiplier: 1.4,
      effectivityScaling: "Weak",

      // ✅ NEW: weather default
      weather: {
        type: "None",
        turnsRemaining: 0,
        isPermanent: false,
      },
    }),
    []
  );

  const [appState, setAppState] = useState<AppState>(initialState);

  const pokemonByName = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of POKEMON_DATA as any[]) {
      if (p?.name) map.set(p.name, p);
    }
    return map;
  }, []);


  const createLocalUid = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `uid_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  };

  const ensureUid = (mon: any) => {
    if (!mon) return mon;
    const notionId = mon?.notionId ? normalizeNotionId(String(mon.notionId)) : "";
    const uid = mon?.uid ?? (notionId ? `notion:${notionId}` : `local:${createLocalUid()}`);
    return { ...mon, uid };
  };

  const ensureUidList = (list: any[]) => {
    const seen = new Set<string>();
    return list.map(member => {
      const mon = ensureUid(member);
      if (seen.has(mon.uid)) mon.uid = "local:" + createLocalUid();
      seen.add(mon.uid);
      return mon;
    });
  };

  const isSameMon = (a: any, b: any) => {
    if (a?.uid && b?.uid) return a.uid === b.uid;
    if (a?.notionId && b?.notionId) {
      return normalizeNotionId(String(a.notionId)) === normalizeNotionId(String(b.notionId));
    }
    return a?.name === b?.name;
  };

  const getSpeciesName = (name?: string) => {
    if (!name) return null;
    if (pokemonByName.has(name)) return name;
    const trimmed = name.replace(/ \d+$/, "");
    return pokemonByName.has(trimmed) ? trimmed : null;
  };

  const backfillHeightWeight = (list: any[]) =>
    list.map((c) => {
      if (!c) return c;
      const needsHeight = typeof c.height !== "number";
      const needsWeight = typeof c.weight !== "number";
      if (!needsHeight && !needsWeight) return c;

      const speciesName = getSpeciesName(c.name);
      if (!speciesName) return c;
      const data = pokemonByName.get(speciesName);
      if (!data) return c;

      return {
        ...c,
        height: needsHeight && typeof data.height === "number" ? data.height : c.height,
        weight: needsWeight && typeof data.weight === "number" ? data.weight : c.weight,
      };
    });

  const normalizeAbilityValue = (ability: any) => {
    if (typeof ability === "string") return ability;
    if (ability && typeof ability.name === "string") return ability.name;
    return null;
  };

  const normalizeAbilities = (list: any[]) =>
    list.map((c) => {
      if (!c) return c;
      if (typeof c.ability === "string" || c.ability === null || c.ability === undefined) {
        return c;
      }
      return {
        ...c,
        ability: normalizeAbilityValue(c.ability),
      };
    });

  const restoreCampaignState = (next: AppState): AppState => {
    const restored = {
      ...initialState,
      ...next,
      combatants: ensureUidList(
        normalizeAbilities(backfillHeightWeight(next.combatants ?? []))
      ),
      noncombatants: ensureUidList(
        normalizeAbilities(backfillHeightWeight(next.noncombatants ?? []))
      ),
      historyEntries: next.historyEntries ?? [],
      weather: next.weather ?? DEFAULT_WEATHER,
    };
    return orderEncounter(restored, restored.combatants);
  };

  // ===== Convenience “setters” to minimize refactor pain =====
  const combatants = appState.combatants;
  const noncombatants = appState.noncombatants;
  const trainers = appState.trainers;
  const historyEntries = appState.historyEntries ?? [];
  const activeIndex = appState.activeIndex;
  const round = appState.round;
  const drawerState = appState.drawerState;
  const turnsTakenThisRound = appState.turnsTakenThisRound;
  const swappingCombatantIndex = appState.swappingCombatantIndex;
  const stabMultiplier = appState.stabMultiplier;
  const effectivityScaling = appState.effectivityScaling;

  // ✅ NEW
  const weather = appState.weather ?? DEFAULT_WEATHER;


  const setCombatants = (updater: any[] | ((prev: any[]) => any[])) => {
    setAppState(prev => orderEncounter(prev, typeof updater === "function" ? updater(prev.combatants) : updater));
  };

  const setNoncombatants = (updater: any[] | ((prev: any[]) => any[])) => {
    setAppState((prev) => ({
      ...prev,
      noncombatants: typeof updater === "function" ? (updater as any)(prev.noncombatants) : updater,
    }));
  };

  const setTrainers = (updater: Trainer[] | ((prev: Trainer[]) => Trainer[])) => {
    setAppState((prev) => ({
      ...prev,
      trainers: typeof updater === "function" ? (updater as any)(prev.trainers) : updater,
    }));
  };

  const setActiveIndex = (updater: number | ((prev: number) => number)) => {
    setAppState((prev) => ({
      ...prev,
      activeIndex: typeof updater === "function" ? (updater as any)(prev.activeIndex) : updater,
    }));
  };

  const setHistoryEntries = (
    updater: HistoryEntry[] | ((prev: HistoryEntry[]) => HistoryEntry[])
  ) => {
    setAppState((prev) => ({
      ...prev,
      historyEntries:
        typeof updater === "function"
          ? (updater as any)(prev.historyEntries ?? [])
          : updater,
    }));
  };

  const setRound = (updater: number | ((prev: number) => number)) => {
    setAppState((prev) => ({
      ...prev,
      round: typeof updater === "function" ? (updater as any)(prev.round) : updater,
    }));
  };

  const setDrawerState = (updater: DrawerState | ((prev: DrawerState) => DrawerState)) => {
    setAppState((prev) => ({
      ...prev,
      drawerState: typeof updater === "function" ? (updater as any)(prev.drawerState) : updater,
    }));
  };

  const setTurnsTakenThisRound = (updater: number[] | ((prev: number[]) => number[])) => {
    setAppState((prev) => ({
      ...prev,
      turnsTakenThisRound:
        typeof updater === "function" ? (updater as any)(prev.turnsTakenThisRound) : updater,
    }));
  };

  const setSwappingCombatantIndex = (
    updater: number | null | ((prev: number | null) => number | null)
  ) => {
    setAppState((prev) => ({
      ...prev,
      swappingCombatantIndex:
        typeof updater === "function" ? (updater as any)(prev.swappingCombatantIndex) : updater,
    }));
  };

  const setStabMultiplier = (updater: number | ((prev: number) => number)) => {
    setAppState((prev) => ({
      ...prev,
      stabMultiplier: typeof updater === "function" ? (updater as any)(prev.stabMultiplier) : updater,
    }));
  };

  const setEffectivityScaling = (updater: string | ((prev: string) => string)) => {
    setAppState((prev) => ({
      ...prev,
      effectivityScaling:
        typeof updater === "function" ? (updater as any)(prev.effectivityScaling) : updater,
    }));
  };

  // ✅ NEW
  const setWeather = (updater: WeatherState | ((prev: WeatherState) => WeatherState)) => {
    setAppState((prev) => {
      const prevWeather = prev.weather ?? DEFAULT_WEATHER;
  
      return {
        ...prev,
        weather: typeof updater === "function" ? (updater as any)(prevWeather) : updater,
      };
    });
  };
  

  // ✅ NEW: campaign persistence hook
  const campaign = useCampaignPersistence<AppState>({
    initialState,
    state: appState,
    restoreState: restoreCampaignState,
    setState: setAppState,
  });

  const [campaignModalOpen, setCampaignModalOpen] = useState(false);

  // ========== Status Damage States (UI-only, not persisted) ==========
  const [statusDamageSummary, setStatusDamageSummary] = useState<
    { name: string; amount: number; source: string }[]
  >([]);
  const [showStatusDamageModal, setShowStatusDamageModal] = useState(false);

  const [priorityModalOpen, setPriorityModalOpen] = useState(false);
  const [prioritySelections, setPrioritySelections] = useState<Record<string, boolean>>({});

  const [damageFlashIndices, setDamageFlashIndices] = useState<number[]>([]);

  // nextturnmodal states (UI-only)
  const [nextTurnModalOpen, setNextTurnModalOpen] = useState(false);
  const [suggestedNextId, setSuggestedNextId] = useState<string | null>(null);
  const [chosenNextId, setChosenNextId] = useState<string | null>(null);
  const indexOfId = (id: string | null) => {
    if (id == null) return null;
    const index = combatants.findIndex(c => c.uid === id);
    return index < 0 ? null : index;
  };
  const suggestedNextIndex = indexOfId(suggestedNextId);
  const chosenNextIndex = indexOfId(chosenNextId);

  const [editingCombatantId, setEditingCombatantId] = useState<string | null>(null);
  const editingCombatantIndex = indexOfId(editingCombatantId);
  const setEditingCombatantIndex = (idx: number | null) => setEditingCombatantId(idx === null ? null : combatants[idx]?.uid ?? null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAbilityDetails, setShowAbilityDetails] = useState(false);
  const [selectedAbilityName, setSelectedAbilityName] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showAddTrainerModal, setShowAddTrainerModal] = useState(false);

  const { ability, loading: abilityLoading, fetchAbility } = useAbilityDetails();

  // ========== Modal Controls ==========
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDamageModal, setShowDamageModal] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const removeIndex = indexOfId(removeId);
  const setRemoveIndex = (idx: number | null) => setRemoveId(idx === null ? null : combatants[idx]?.uid ?? null);
  const [damageTargetId, setDamageTargetId] = useState<string | null>(null);
  const damageTargetIndex = indexOfId(damageTargetId);
  const setDamageTargetIndex = (idx: number | null) => setDamageTargetId(idx === null ? null : combatants[idx]?.uid ?? null);

  // ========== Stat Modifier State ==========
  const [selectedStat, setSelectedStat] = useState<string | null>(null);
  const [selectedCombatantId, setSelectedCombatantId] = useState<string | null>(null);

  // secondary status modal
  const [secondaryStatusModalId, setSecondaryStatusModalId] = useState<string | null>(null);
  const secondaryStatusModalIndex = indexOfId(secondaryStatusModalId);
  const setSecondaryStatusModalIndex = (idx: number | null) => setSecondaryStatusModalId(idx === null ? null : combatants[idx]?.uid ?? null);
  const openStatusModal = (index: number) => setSecondaryStatusModalIndex(index);
  const closeStatusModal = () => setSecondaryStatusModalIndex(null);

  const updateSecondaryStatuses = (index: number, newStatuses: { name: string; turns?: number }[]) => {
    setCombatants((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        secondaryStatuses: [...newStatuses],
      };
      return updated;
    });
  };

  function healAllCombatants() {
    setCombatants((prev) =>
      prev.map((c) => ({
        ...c,
        totalStats: {
          ...c.totalStats,
          HP: c.totalStats.maxHP,
        },
      }))
    );

    setNoncombatants((prev) =>
      prev.map((c) => ({
        ...c,
        totalStats: {
          ...c.totalStats,
          HP: c.totalStats.maxHP,
          PP: c.totalStats.maxPP,
        },
        status: null,
        secondaryStatuses: [],
      }))
    );
  }

  function endCombat() {
    addHistoryEntry("End Combat", []);
    setRound(0);
    setActiveIndex(-1);
    setTurnsTakenThisRound([]);
  
    // clear weather at end combat
    setWeather({
      type: "None",
      turnsRemaining: 0,
      isPermanent: false,
    });
  
    setCombatants((prev) =>
      prev.map((c) => ({
        ...c,
        // clear volatile statuses
        secondaryStatuses: [],
  
        // clear all stat stage changes
        stageModifiers: {
          Attack: 0,
          Defense: 0,
          SpecialAttack: 0,
          SpecialDefense: 0,
          Speed: 0,
          Accuracy: 0,
          Evasion: 0,
        },
  
        // optional: clear priority flags
        priority: 0,
      }))
    );
  }
  

  function applyPrioritySelections() {
    const next = orderEncounter(appState, combatants.map(c => ({
      ...c, priority: prioritySelections[c.uid] ? 1 : 0,
    })));
    setAppState({ ...next, turnsTakenThisRound: [] });
    setPrioritySelections({});
    setPriorityModalOpen(false);
    setSuggestedNextId(next.combatants[0]?.uid ?? null);
    setChosenNextId(next.combatants[0]?.uid ?? null);
    setNextTurnModalOpen(true);
  }

  function beginBattle() {
    addHistoryEntry("Begin Combat", []);
    setRound(1);
    setActiveIndex(-1);
    setTurnsTakenThisRound([]);
    setCombatants((prev) => prev.map((c) => ({ ...c, priority: 0 })));
    setPriorityModalOpen(true);
    addHistoryEntry("Round 1 Start", []);
  }

  function openNextTurn() {
    const { eligibleIndices } = getNextTurnOptions(combatants.length, turnsTakenThisRound, activeIndex);
    const nextIndex = eligibleIndices[0];
    if (nextIndex === undefined) {
      if (activeIndex >= 0) endRoundAndStartNext();
      return;
    }

    setSuggestedNextId(combatants[nextIndex].uid);
    setChosenNextId(combatants[nextIndex].uid);
    setNextTurnModalOpen(true);
  }

  function handleNextTurnConfirmed(nextIndex: number | null) {
    if (!nextTurnModalOpen || nextIndex === null) return;
    const { eligibleIndices, completedAfterConfirm } = getNextTurnOptions(
      combatants.length,
      turnsTakenThisRound,
      activeIndex,
    );
    if (!eligibleIndices.includes(nextIndex)) return;

    setNextTurnModalOpen(false);
    if (activeIndex >= 0) processEndOfTurnEffects();
    const nextId = combatants[nextIndex].uid;
    const completedIds = new Set(completedAfterConfirm.map(index => combatants[index].uid));
    setAppState(prev => ({
      ...prev,
      activeIndex: prev.combatants.findIndex(c => c.uid === nextId),
      turnsTakenThisRound: prev.combatants.flatMap((c, index) => completedIds.has(c.uid) ? [index] : []),
    }));
  }

  function processEndOfTurnEffects() {
    const damageLog: { name: string; amount: number; source: string }[] = [];

    const updatedCombatants = combatants.map((c, i) => {
      let newC = { ...c, totalStats: { ...c.totalStats } };

      const maxHP = c.totalStats?.maxHP ?? 1;

      // ---- Primary status end-of-turn handling (only active mon) ----
      if (i === activeIndex && c.status) {
        let turnsLeft = (c.status.turns ?? 1) - 1;

        if (c.status.name === "Badly Poisoned") {
          turnsLeft = (c.status.turns ?? 0) + 1;
        }

        if (["Burn", "Poison", "Frostbite"].includes(c.status.name)) {
          const dmg = Math.floor(maxHP / 8);
          const currentHP = newC.totalStats?.HP ?? 0;
          newC.totalStats.HP = Math.max(0, currentHP - dmg);
          damageLog.push({ name: c.name, amount: dmg, source: c.status.name });
        }

        if (c.status.name === "Badly Poisoned") {
          const poisonTurns = turnsLeft;
          const dmg = Math.floor((maxHP / 16) * poisonTurns);
          const currentHP = newC.totalStats?.HP ?? 0;
          newC.totalStats.HP = Math.max(0, currentHP - dmg);
          damageLog.push({ name: c.name, amount: dmg, source: "Badly Poisoned" });
        }

        newC.status =
          ["Badly Poisoned"].includes(c.status.name) || turnsLeft > 0
            ? { ...c.status, turns: turnsLeft }
            : null;
      }

      // ---- Secondary statuses end-of-turn handling (only active mon) ----
      if (i === activeIndex && Array.isArray(c.secondaryStatuses)) {
        const newSecondary = c.secondaryStatuses
          .map((s: any) => {
            let newS = { ...s };

            if (s.name === "Cursed") {
              const dmg = Math.floor(maxHP / 4);
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Cursed" });
            }

            if (typeof s.turns === "number") {
              newS.turns = s.turns - 1;
            }

            return newS;
          })
          .filter((s: any) => s.turns === undefined || s.turns > 0);

        newC.secondaryStatuses = newSecondary;
      }

      // ✅ NEW: Weather chip damage (only active mon)
      if (i === activeIndex) {
        const w = weather ?? { type: "None", turnsRemaining: 0, isPermanent: false };
        const types: string[] = Array.isArray(c.types) ? c.types : [];

        if (w.type === "Hail") {
          const isIce = types.includes("Ice");
          if (!isIce) {
            const dmg = Math.floor(maxHP / 16);
            if (dmg > 0) {
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Hail" });
            }
          }
        }

        if (w.type === "Sandstorm") {
          const immune = types.includes("Rock") || types.includes("Ground") || types.includes("Steel");
          if (!immune) {
            const dmg = Math.floor(maxHP / 16);
            if (dmg > 0) {
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Sandstorm" });
            }
          }
        }

        // Fog: no effect
        // Rain/Sun: handled in damage calculator only
        // Strong Winds: handled in damage calculator only
      }

      return newC;
    });

    if (damageLog.length > 0) {
      setStatusDamageSummary(damageLog);
      setShowStatusDamageModal(true);
    }

    setCombatants(updatedCombatants);
  }


  // ✅ NEW: decrement weather at end-of-round
  function tickWeatherAtEndOfRound() {
    setWeather((prev) => {
      if (prev.type === "None") return prev;
      if (prev.isPermanent) return prev;

      const nextTurns = Math.max(0, (prev.turnsRemaining ?? 0) - 1);

      if (nextTurns === 0) {
        return { type: "None", turnsRemaining: 0, isPermanent: false };
      }

      return { ...prev, turnsRemaining: nextTurns };
    });
  }

  function endRoundAndStartNext() {
    processEndOfTurnEffects();

    // ✅ NEW: weather decrements when a round ends
    tickWeatherAtEndOfRound();

    setTurnsTakenThisRound([]);
    const nextRound = round + 1;
    setRound(nextRound);
    addHistoryEntry(`Round ${nextRound} Start`, []);

    setCombatants((prev) => prev.map((c) => ({ ...c, priority: 0 })));

    setPriorityModalOpen(true);
    setActiveIndex(-1);
  }

  // ---------------------------------------------------------------------------
  // ---------------------- Noncombatant Functions -----------------------------
  // ---------------------------------------------------------------------------

  function addNoncombatant(newNoncombatant: any) {
    const fallbackPP = (newNoncombatant.level ?? 1) + 15;

    const updated = ensureUid({
      ...newNoncombatant,
      types: newNoncombatant.types || [],
      totalStats: {
        ...newNoncombatant.totalStats,
        HP: newNoncombatant.totalStats?.HP ?? 1,
        maxHP: newNoncombatant.totalStats?.maxHP ?? 1,
        PP: newNoncombatant.totalStats?.PP ?? fallbackPP,
        maxPP: newNoncombatant.totalStats?.maxPP ?? fallbackPP,
      },
    });

    setNoncombatants((prev) => [...prev, updated]);
  }

  function editNoncombatant(updatedNoncombatant: any) {
    const withUid = ensureUid(updatedNoncombatant);
    setNoncombatants((prev) =>
      prev.map((mon) => (isSameMon(mon, withUid) ? withUid : mon))
    );
  }

  function removeNoncombatant(index: number) {
    setNoncombatants((prev) => prev.filter((_, i) => i !== index));
  }

  function updateNoncombatantPP(index: number, newPP: number) {
    setNoncombatants((prev) =>
      prev.map((mon, i) =>
        i === index
          ? {
              ...mon,
              totalStats: {
                ...mon.totalStats,
                PP: Math.max(0, Math.min(newPP, mon.totalStats.maxPP)),
              },
            }
          : mon
      )
    );
  }

  function updateNoncombatantHP(index: number, newHP: number) {
    setNoncombatants((prev) =>
      prev.map((mon, i) =>
        i === index
          ? {
              ...mon,
              totalStats: {
                ...mon.totalStats,
                HP: Math.max(0, Math.min(newHP, mon.totalStats.maxHP)),
              },
            }
          : mon
      )
    );
  }

  function updateNoncombatantStatus(index: number, status: string, turns: number) {
    setNoncombatants((prev) =>
      prev.map((mon, i) => {
        if (i !== index) return mon;
        return {
          ...mon,
          status: status !== "None" ? { name: status, turns } : null,
        };
      })
    );
  }

  function getTrainerNameById(trainerId: string): string {
    const trainer = trainers.find((t) => t.id === trainerId);
    return trainer?.name ?? "—";
  }

  function addTrainer(name: string): string {
    const newTrainer = {
      id: crypto.randomUUID(),
      name,
      notionId: null,
    };
    setTrainers((prev) => [...prev, newTrainer]);
    return newTrainer.id;
  }

  function updateTrainerNotionId(trainerId: string, notionId: string) {
    setTrainers((prev) =>
      prev.map((t) => (t.id === trainerId ? { ...t, notionId } : t))
    );
  }

  function renameTrainer(trainerId: string, name: string) {
    setTrainers((prev) =>
      prev.map((t) => (t.id === trainerId ? { ...t, name } : t))
    );
  }

  function deleteTrainer(trainerId: string) {
    setTrainers((prev) => prev.filter((t) => t.id !== trainerId));
    setCombatants((prev) =>
      prev.map((c) => (c.trainerId === trainerId ? { ...c, trainerId: null } : c))
    );
    setNoncombatants((prev) =>
      prev.map((c) => (c.trainerId === trainerId ? { ...c, trainerId: null } : c))
    );
  }

  function addTrainerWithNotionId(name: string, notionId: string | null) {
    const id = addTrainer(name);
    if (notionId) {
      updateTrainerNotionId(id, notionId);
    }
  }

  function purgeUnassignedPokemon() {
    setCombatants((prev) => prev.filter((c) => !!c.trainerId));
    setNoncombatants((prev) => prev.filter((c) => !!c.trainerId));
  }

  function handleFlashDamage(indices: number[]) {
    setDamageFlashIndices(indices);
    setTimeout(() => setDamageFlashIndices([]), 500);
  }

  function confirmRemoveCombatant(index: number) {
    setCombatants((prev) => prev.filter((_, i) => i !== index));
    setRemoveIndex(null);
  }

  function getUniqueCombatantName(existing: any[], baseName: string) {
    let uniqueName = baseName || "Unknown";
    let count = 1;

    while (existing.some((mon) => mon.name === uniqueName)) {
      uniqueName = `${baseName || "Unknown"} ${count}`;
      count++;
    }

    return uniqueName;
  }

  function addCombatantToList(newCombatant: any) {
    setCombatants((prev) => {
      if (!prev) return [newCombatant];

      const baseName = newCombatant.name.trim();
      const uniqueName = getUniqueCombatantName(prev, baseName);

      const updatedCombatant = ensureUid({
        ...newCombatant,
        name: uniqueName,
        types: newCombatant.types || [],
        totalStats: {
          ...newCombatant.totalStats,
          HP: newCombatant.totalStats.HP ?? 1,
          maxHP: newCombatant.totalStats.maxHP ?? 1,
          PP: newCombatant.totalStats.PP ?? (newCombatant.level + 15),
          maxPP: newCombatant.totalStats.maxPP ?? (newCombatant.level + 15),
          priority: 0,
        },
      });

      if (prev.some(c => c.uid === updatedCombatant.uid)) updatedCombatant.uid = "local:" + createLocalUid();
      return [...prev, updatedCombatant];
    });
  }

  const [syncProgress, setSyncProgress] = useState("");
  async function syncFromNotion(): Promise<string> {
    setSyncProgress("Reading Notion roster…");
    try {
      return await syncCurrentRoster();
    } finally {
      setSyncProgress("");
    }
  }

  async function syncCurrentRoster(): Promise<string> {
    const campaignId = campaign.getActiveCampaignId();
    const trainerNotionIds = trainers.flatMap((trainer) =>
      trainer.notionId?.trim() ? [normalizeNotionId(trainer.notionId)] : [],
    );
    if (!trainerNotionIds.length) throw new Error("Link a trainer to Notion before syncing.");

    const records = await readRosterSync(trainerNotionIds, () => campaign.getActiveCampaignId() === campaignId,
      seconds => setSyncProgress(`Notion paused the sync. Resuming in ${seconds}s…`));
    if (!records.length) return "No Pokémon found for the linked trainers.";

    let natureMap: ReturnType<typeof buildNatureMap> | undefined;
    if (records.some((record) => record.nature)) {
      const natures = await fetch("/api/all-natures").then((res) => res.ok ? res.json() : null).catch(() => null);
      if (!Array.isArray(natures?.natures) || !natures.natures.length) {
        throw new Error("Notion nature data was unavailable. Your roster was kept.");
      }
      natureMap = buildNatureMap(natures.natures);
    }

    if (campaign.getActiveCampaignId() !== campaignId) {
      throw new Error("The campaign changed during sync. Sync again in the intended campaign.");
    }
    setAppState(previous => {
      if (campaign.getActiveCampaignId() !== campaignId) return previous;
      const merged = mergeNotionRoster(previous, records, name => pokemonByName.get(name), getSpeciesName, natureMap);
      return orderEncounter(merged, merged.combatants);
    });
    const moveCount = records.reduce((count, record) => count + record.moves.length, 0);
    return `${records.length} Pokémon synced with ${moveCount} move assignments.`;
  }

  function handleAddCombatant(newCombatant: any) {
    addCombatantToList(newCombatant);

    setShowAddModal(false);
  }

  function handleEditCombatant(updatedCombatant: any) {
    const withUid = ensureUid(updatedCombatant);
    setCombatants((prev) =>
      prev.map((c) => (isSameMon(c, withUid) ? withUid : c))
    );
  }

  function updateHP(index: number, newHP: number) {
    setCombatants((prev) =>
      prev.map((c, i) =>
        i === index
          ? {
              ...c,
              totalStats: {
                ...c.totalStats,
                HP: Math.max(0, Math.min(newHP, c.totalStats.maxHP)),
              },
            }
          : c
      )
    );
  }

  function updatePP(index: number, newPP: number) {
    setCombatants((prev) =>
      prev.map((c, i) =>
        i === index
          ? {
              ...c,
              totalStats: {
                ...c.totalStats,
                PP: Math.max(0, Math.min(newPP, c.totalStats.maxPP)),
              },
            }
          : c
      )
    );
  }

  function adjustStage(combatantIndex: number, stat: string, delta: number) {
    setAppState((prev) => {
      const updatedCombatants = prev.combatants.map((combatant, idx) => {
        if (idx !== combatantIndex) return combatant;

        const oldStage = combatant.stageModifiers?.[stat] ?? 0;
        const newStage = Math.max(-6, Math.min(6, oldStage + delta));
        return {
          ...combatant,
          stageModifiers: {
            ...combatant.stageModifiers,
            [stat]: newStage,
          },
        };
      });

      return orderEncounter(prev, updatedCombatants);
    });
  }

  function handleStatusChange(index: number, status: string, turns: number) {
    setCombatants((prev) =>
      prev.map((c, i) =>
        i === index ? { ...c, status: status !== "None" ? { name: status, turns } : null } : c
      )
    );
  }

  function applyDirectDamage(damage: number) {
    if (damageTargetIndex === null) return;

    setCombatants((prev) =>
      prev.map((c, i) =>
        i === damageTargetIndex
          ? {
              ...c,
              totalStats: {
                ...c.totalStats,
                HP: Math.max(0, c.totalStats.HP - damage),
              },
            }
          : c
      )
    );
    setDamageTargetIndex(null);
  }

  function applyDamage(damageResults: { index: number; damage: number }[]) {
    const damageById = new Map(damageResults.map(hit => [combatants[hit.index]?.uid, hit.damage]));
    setCombatants((prev) =>
      prev.map(c => {
        const damage = damageById.get(c.uid);
        if (damage === undefined) return c;
        return {
          ...c,
          totalStats: {
            ...c.totalStats,
            HP: Math.max(0, c.totalStats.HP - damage),
          },
        };
      })
    );
  }

  function openAbilityDetails(name: string) {
    setSelectedAbilityName(name);
    setShowAbilityDetails(true);
    fetchAbility(name);
  }

  function addHistoryEntry(title: string, lines: string[]) {
    setHistoryEntries((prev) => [
      {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        title,
        lines,
      },
      ...prev,
    ]);
  }

  const emptyCombatant = {
    name: "",
    level: 5,
    baseStats: {
      baseHP: 10,
      baseSpeed: 10,
      baseAttack: 10,
      baseDefense: 10,
      baseSpAttack: 10,
      baseSpDefense: 10,
    },
    types: [],
    trainerId: null,
    moves: [],
    ability: "",
    item: "",
    nature: "",
    isMinion: false,
    isBoss: false,
    secondaryStatuses: [],
    totalStats: {
      HP: 1,
      maxHP: 1,
      PP: 1,
      maxPP: 1,
    },
  };

  const selectedCombatantIndex =
    selectedCombatantId === null
      ? null
      : combatants.findIndex((c) => c?.uid === selectedCombatantId);
  const selectedCombatant =
    selectedCombatantIndex !== null && selectedCombatantIndex >= 0
      ? combatants[selectedCombatantIndex]
      : null;

  return (
    <div className="battle-console dark">
      <header className="console-nav">
        <div className="brand"><span className="brand-mark" aria-hidden="true"/> Pokémon Tracker</div>
        {syncProgress && <span role="status" className="text-sm">{syncProgress}</span>}
        <nav aria-label="Encounter tools" className="utility-nav">
          <button onClick={() => setCampaignModalOpen(true)}>Campaigns…</button>
          <button onClick={() => setShowHistory(true)}>History</button>
          <button onClick={() => setShowDamageModal(true)}>Damage Calculator</button>
          <button onClick={() => setShowSettings(true)}>Settings</button>
        </nav>
      </header>
      {campaign.isHydrating && <div role="status">Loading campaign…</div>}
      {campaign.error ? (
        <div className="mb-3 flex items-center gap-2 text-xs text-red-200">
          <span role="alert">Save system: {campaign.error}</span>
          {campaign.saveError && (
            <Button size="sm" onClick={campaign.saveCurrentCampaign}>Retry save</Button>
          )}
        </div>
      ) : null}

      <header className="encounter-banner">
        <div><p>{campaign.campaigns.find(c => c.id === campaign.activeId)?.name ?? "Encounter"}</p><h1>Battle console</h1></div>
        <div className="turn-strip"><div><small>Round {round}</small>
          <strong>{combatants[activeIndex]?.name ?? (round ? "Choose next combatant" : "Preparing encounter")}</strong></div>
          <button disabled={!combatants.length} onClick={round ? openNextTurn : beginBattle}>
            {round ? "Next Turn" : "Begin Battle"}
          </button>
        </div>
      </header>
      <details className="weather-bar"><summary>Field conditions · {weather.type}{weather.type !== "None" && (weather.isPermanent ? " · Permanent" : " · " + weather.turnsRemaining + " turns")}</summary>
        <div className="ml-auto flex items-center gap-3 bg-black/20 border border-white/20 rounded px-3 py-2">
          <div className="text-white text-sm font-semibold">Weather</div>

          <div className="w-44">
            <Select
              value={weather.type}
              onValueChange={(val) => {
                const nextType = val as WeatherType;

                if (nextType === "None") {
                  setWeather({ type: "None", turnsRemaining: 0, isPermanent: false });
                  return;
                }

                setWeather((prev) => ({
                  ...prev,
                  type: nextType,
                  // if switching from None -> something, give a sensible default
                  turnsRemaining: prev.type === "None" ? 5 : Math.max(1, prev.turnsRemaining ?? 5),
                }));
              }}
            >
              <SelectTrigger className="w-full text-white">
  <SelectValue className="text-white" placeholder="Select Weather" />
</SelectTrigger>

              <SelectContent>
                {WEATHER_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <label className="inline-flex items-center gap-2 text-white text-sm select-none">
            <input
              type="checkbox"
              className="form-checkbox"
              checked={weather.isPermanent}
              disabled={weather.type === "None"}
              onChange={() => {
                setWeather((prev) => {
                  if (prev.type === "None") return prev;
                  const nextPerm = !prev.isPermanent;
                  return {
                    ...prev,
                    isPermanent: nextPerm,
                    turnsRemaining: nextPerm ? prev.turnsRemaining : Math.max(1, prev.turnsRemaining || 5),
                  };
                });
              }}
            />
            Permanent
          </label>

          <div className="flex items-center gap-2">
            <span className="text-white text-sm">Turns</span>
            <input
              type="number"
              className="w-16 text-center bg-gray-700 border rounded p-1 text-white"
              value={weather.turnsRemaining}
              min={0}
              disabled={weather.type === "None" || weather.isPermanent}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                setWeather((prev) => {
                  if (prev.type === "None") return prev;
                  if (prev.isPermanent) return prev;
                  const nextTurns = Number.isFinite(n) ? Math.max(0, n) : 0;
                  return { ...prev, turnsRemaining: nextTurns };
                });
              }}
            />
          </div>
        </div>
      </details>

      {/* Noncombatant Drawer */}
      <NoncombatantDrawer
        drawerState={drawerState}
        setDrawerState={setDrawerState}
        noncombatants={noncombatants}
        combatants={combatants}
        addNoncombatant={addNoncombatant}
        editNoncombatant={editNoncombatant}
        removeNoncombatant={removeNoncombatant}
        updateNoncombatantStatus={updateNoncombatantStatus}
        updateNoncombatantHP={updateNoncombatantHP}
        updateNoncombatantPP={updateNoncombatantPP}
        addCombatant={handleAddCombatant}
        getTrainerNameById={getTrainerNameById}
        trainers={trainers}
        onAddTrainer={addTrainer}
        onUpdateTrainerNotionId={updateTrainerNotionId}
        onSyncFromNotion={syncFromNotion}
        onRenameTrainer={renameTrainer}
        onDeleteTrainer={deleteTrainer}
        onPurgeUnassignedPokemon={purgeUnassignedPokemon}
        onOpenAddTrainer={() => setShowAddTrainerModal(true)}
        applyDamage={applyDamage}
        stabMultiplier={stabMultiplier}
        effectivityScaling={effectivityScaling}
        onFlashDamage={handleFlashDamage}
          weather={weather}
          onLogHistory={(entry: { title: string; lines: string[] }) => addHistoryEntry(entry.title, entry.lines)}
        swappingCombatantIndex={swappingCombatantIndex}
        setSwappingCombatantIndex={setSwappingCombatantIndex}
        handleSwap={(noncombatantToSwapIn: any) => {
          if (swappingCombatantIndex === null) return;

          const outgoing = {
            ...combatants[swappingCombatantIndex],
            secondaryStatuses: [],
            stageModifiers: {
              Attack: 0,
              Defense: 0,
              SpecialAttack: 0,
              SpecialDefense: 0,
              Speed: 0,
              Accuracy: 0,
              Evasion: 0,
            },
          };

          setAppState((prev) => {
            const combatantsWithoutOutgoing = prev.combatants.filter(
              (_, i) => i !== swappingCombatantIndex
            );
            const baseName = String(noncombatantToSwapIn.name ?? "").trim() || "Unknown";
            let uniqueName = baseName;
            let count = 1;

            while (combatantsWithoutOutgoing.some((mon) => mon.name === uniqueName)) {
              uniqueName = `${baseName} ${count}`;
              count++;
            }

            const fallbackPP = (noncombatantToSwapIn.level ?? 1) + 15;
            const updatedCombatant = {
              ...noncombatantToSwapIn,
              name: uniqueName,
              types: noncombatantToSwapIn.types || [],
              totalStats: {
                ...noncombatantToSwapIn.totalStats,
                HP: noncombatantToSwapIn.totalStats?.HP ?? 1,
                maxHP: noncombatantToSwapIn.totalStats?.maxHP ?? 1,
                PP: noncombatantToSwapIn.totalStats?.PP ?? fallbackPP,
                maxPP: noncombatantToSwapIn.totalStats?.maxPP ?? fallbackPP,
              },
              priority: 0,
            };

            return orderEncounter(prev, [...combatantsWithoutOutgoing, updatedCombatant], {
              from: outgoing.uid, to: updatedCombatant.uid,
            });
          });

          setNoncombatants((prev) =>
            prev.filter((mon) => !isSameMon(mon, noncombatantToSwapIn))
          );
          setNoncombatants((prev) => [...prev, outgoing]);

          setSwappingCombatantIndex(null);
          setDrawerState("closed");
        }}
      />

      <EncounterWorkspace key={JSON.stringify([campaign.activeId, combatants[activeIndex]?.uid, round])}
        members={combatants} activeIndex={activeIndex} taken={turnsTakenThisRound} reserveCount={noncombatants.length}
        trainerName={getTrainerNameById} add={() => setShowAddModal(true)} reserves={() => setDrawerState("full")}
        edit={setEditingCombatantIndex} directDamage={setDamageTargetIndex} ability={openAbilityDetails}
        weather={weather} stabMultiplier={stabMultiplier} effectivityScaling={effectivityScaling}
        applyDamage={applyDamage} flash={handleFlashDamage} log={entry => addHistoryEntry(entry.title, entry.lines)}/>
      <details className="table-tools"><summary>Roster management</summary>
        <div className="panel-actions"><button onClick={healAllCombatants}>Heal All</button>
          <button onClick={endCombat}>End Combat</button></div>
        <div className="overflow-x-auto mt-3">

      <CombatantsTable
        combatants={combatants}
        activeIndex={activeIndex}
        turnsTakenThisRound={turnsTakenThisRound}
        inCombat={round > 0}
        onOpenAbilityDetails={openAbilityDetails}
        setRemoveIndex={setRemoveIndex}
        setSelectedStat={setSelectedStat}
        setSelectedCombatantId={setSelectedCombatantId}
        updateHP={updateHP}
        updatePP={updatePP}
        handleStatusChange={handleStatusChange}
        setDamageTargetIndex={setDamageTargetIndex}
        setEditingCombatantIndex={setEditingCombatantIndex}
        isDrawerOpen={drawerState !== "closed"}
        setSwappingCombatantIndex={setSwappingCombatantIndex}
        setDrawerState={setDrawerState}
        swappingCombatantIndex={swappingCombatantIndex}
        updateSecondaryStatuses={updateSecondaryStatuses}
        openStatusModal={openStatusModal}
        damageFlashIndices={damageFlashIndices}
      />

        </div>
      </details>

      {/* Remove Combatant Modal */}
      <RemoveCombatantModal
        isOpen={removeIndex !== null}
        combatantName={removeIndex !== null ? combatants[removeIndex].name : ""}
        isCombatant={true}
        onConfirm={() => removeIndex !== null && confirmRemoveCombatant(removeIndex)}
        onSaveToDrawer={() => {
          if (removeIndex !== null) {
            const removedMon = combatants[removeIndex];
            confirmRemoveCombatant(removeIndex);
            addNoncombatant({
              ...removedMon,
              stageModifiers: {
                Attack: 0,
                Defense: 0,
                SpecialAttack: 0,
                SpecialDefense: 0,
                Speed: 0,
                Accuracy: 0,
                Evasion: 0,
              },
            });
          }
        }}
        onCancel={() => setRemoveIndex(null)}
      />

      <NextTurnOverrideModal
        isOpen={nextTurnModalOpen}
        onClose={() => setNextTurnModalOpen(false)}
        combatants={combatants}
        suggested={suggestedNextIndex}
        chosen={chosenNextIndex}
        setChosen={index => setChosenNextId(index == null ? null : combatants[index]?.uid ?? null)}
        onConfirm={handleNextTurnConfirmed}
        turnsTakenThisRound={turnsTakenThisRound}
        activeIndex={activeIndex}
      />

      <PriorityModal
        isOpen={priorityModalOpen}
        onClose={() => setPriorityModalOpen(false)}
        combatants={combatants}
        selections={prioritySelections}
        setSelections={setPrioritySelections}
        onConfirm={applyPrioritySelections}
      />

      {/* Add Combatant Modal (Edit layout) */}
      {showAddModal && (
        <EditCombatantModal
          isOpen={true}
          onClose={() => setShowAddModal(false)}
          combatant={emptyCombatant}
          context="combatant"
          mode="add"
          onConfirm={(newCombatant: any) => {
            addCombatantToList(newCombatant);
            setShowAddModal(false);
          }}
          trainers={trainers}
          onAddTrainer={addTrainer}
          combatants={combatants}
          applyDamage={applyDamage}
          stabMultiplier={stabMultiplier}
          effectivityScaling={effectivityScaling}
          onFlashDamage={handleFlashDamage}
          weather={weather}
          onLogHistory={(entry: { title: string; lines: string[] }) => addHistoryEntry(entry.title, entry.lines)}
        />
      )}

      {/* Stat Stage Modifier Modal */}
      <StatStageModifierModal
        isOpen={selectedStat !== null && selectedCombatantIndex !== null && selectedCombatantIndex >= 0}
        selectedStat={selectedStat}
        combatantIndex={selectedCombatantIndex}
        combatant={selectedCombatant}
        onClose={() => {
          setSelectedStat(null);
          setSelectedCombatantId(null);
        }}
        adjustStage={adjustStage}
      />

      {/* Direct Damage Modal */}
      {damageTargetIndex !== null && (
        <DirectDamageModal
          isOpen={true}
          onClose={() => setDamageTargetIndex(null)}
          combatant={combatants[damageTargetIndex]}
          applyDamage={applyDirectDamage}
        />
      )}

      {secondaryStatusModalIndex !== null && (
        <SecondaryStatusModal
          isOpen={true}
          onClose={closeStatusModal}
          combatant={combatants[secondaryStatusModalIndex]}
          updateStatuses={(newStatuses: any) =>
            updateSecondaryStatuses(secondaryStatusModalIndex, newStatuses)
          }
        />
      )}

      {editingCombatantIndex !== null && (
        <EditCombatantModal
          isOpen={true}
          onClose={() => setEditingCombatantIndex(null)}
          combatant={combatants[editingCombatantIndex]}
          context="combatant"
          onConfirm={(updatedCombatant: any) => {
            setAppState((prev) => {
              const updatedCombatants = prev.combatants.map((c, i) =>
                i === editingCombatantIndex ? updatedCombatant : c
              );
              return orderEncounter(prev, updatedCombatants);
            });
            setEditingCombatantIndex(null);
          }}
          onDuplicate={(duplicateCombatant: any) => {
            addCombatantToList(duplicateCombatant);
            setEditingCombatantIndex(null);
          }}
          trainers={trainers}
          onAddTrainer={addTrainer}
          combatants={combatants}
          applyDamage={applyDamage}
          stabMultiplier={stabMultiplier}
          effectivityScaling={effectivityScaling}
          onFlashDamage={handleFlashDamage}
          weather={weather}
          onLogHistory={(entry: { title: string; lines: string[] }) => addHistoryEntry(entry.title, entry.lines)}
        />
      )}

      <AbilityDetailsModal
        isOpen={showAbilityDetails}
        onClose={() => {
          setShowAbilityDetails(false);
          setSelectedAbilityName(null);
        }}
        ability={ability}
        loading={abilityLoading || (showAbilityDetails && !ability && !!selectedAbilityName)}
      />

      <HistoryModal
        isOpen={showHistory}
        onClose={() => setShowHistory(false)}
        entries={historyEntries}
        onClear={() => setHistoryEntries([])}
      />

      <AddTrainerModal
        isOpen={showAddTrainerModal}
        onClose={() => setShowAddTrainerModal(false)}
        onConfirm={addTrainerWithNotionId}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        stabMultiplier={stabMultiplier}
        setStabMultiplier={setStabMultiplier}
        effectivityScaling={effectivityScaling}
        setEffectivityScaling={setEffectivityScaling}
      />

      {/* Damage Calculator Modal */}
      <DamageCalculatorModal
        isOpen={showDamageModal}
        onClose={() => setShowDamageModal(false)}
        combatants={combatants}
        applyDamage={applyDamage}
        stabMultiplier={stabMultiplier}
        effectivityScaling={effectivityScaling}
        onFlashDamage={handleFlashDamage}
        weather={weather}
        onLogHistory={(entry: { title: string; lines: string[] }) => addHistoryEntry(entry.title, entry.lines)}
      />

      {showStatusDamageModal && (
        <div className="fixed top-1/2 left-1/2 z-50 w-80 bg-gray-800 text-white border border-gray-600 rounded-lg shadow-lg transform -translate-x-1/2 -translate-y-1/2 p-4">
          <h2 className="text-lg font-bold mb-3 text-center">Status Damage</h2>
          <ul className="text-sm space-y-1 max-h-40 overflow-y-auto">
            {statusDamageSummary.map((entry, idx) => (
              <li key={idx} className="flex justify-between">
                <span>
                  <strong>{entry.name}</strong>
                  <span className="text-gray-400 italic ml-1">({entry.source})</span>
                </span>
                <span className="text-red-400">-{entry.amount} HP</span>
              </li>
            ))}
          </ul>
          <div className="text-center mt-4">
            <Button onClick={() => setShowStatusDamageModal(false)} className="bg-gray-600 hover:bg-gray-700">
              OK
            </Button>
          </div>
        </div>
      )}

      {/* ✅ NEW: Campaign picker modal */}
      <CampaignPickerModal
        isOpen={campaignModalOpen}
        onClose={() => setCampaignModalOpen(false)}
        campaigns={campaign.campaigns}
        activeId={campaign.activeId}
        onCreate={campaign.createCampaign}
        onLoad={campaign.loadCampaign}
        onRename={campaign.renameCampaign}
        onDelete={campaign.deleteCampaign}
        onDuplicate={campaign.duplicateCampaign}
        onExport={campaign.exportCampaign}
        onImport={campaign.importCampaign}
        error={campaign.error}
      />
    </div>
  );
}




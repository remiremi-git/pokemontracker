"use client";
import { SpeciesIcon } from "../SpeciesIcon";
import { ConfirmAction } from "../modals/ConsoleDialog";

import React, { useMemo, useState, useEffect, useRef } from "react";
import { ReferenceButton } from "../references/ReferenceNavigation";
import EditCombatantModal from "../modals/EditCombatantModal";
import { AbilityEffect, Points, StatusControl, TypeBadges } from "../ParticipantControls";

export default function ReservePanel(props: any) {
  const {
    drawerState = "closed",
    setDrawerState = () => {},
    noncombatants = [],
    combatants = [],
    addNoncombatant,
    editNoncombatant,
    removeNoncombatant,
    updateNoncombatantStatus,
    updateNoncombatantHP,
    updateNoncombatantPP,
    onPromoteReserves,
    trainers = [],
    onAddTrainer,
    onUpdateTrainerNotionId = () => {},
    onSyncFromNotion = async () => {},
    onRenameTrainer = () => {},
    onDeleteTrainer = () => {},
    onPurgeUnassignedPokemon = () => {},
    onOpenAddTrainer = () => {},
    getTrainerNameById = () => "—",
    applyDamage,
    stabMultiplier,
    effectivityScaling,
    onFlashDamage,
    onLogHistory,
    weather,
    swappingCombatantIndex = null,
    handleSwap = () => {},
  } = props;

  const swappingTrainerId =
    swappingCombatantIndex !== null
      ? combatants[swappingCombatantIndex]?.trainerId
      : null;

  const visibleNoncombatants =
    swappingTrainerId !== null
      ? noncombatants.filter((mon: any) => mon.trainerId === swappingTrainerId)
      : noncombatants;

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const editingNoncombatant = noncombatants.find((member: any) => member.uid === editingUid);
  const [confirmation, setConfirmation] = useState<{title:string; message:string; action:string; apply:()=>void} | null>(null);
  const [trainerFilter, setTrainerFilter] = useState("");
  const lastTrainerFilterRef = useRef("");
  const trainerFilterRef = useRef(trainerFilter);
  const wasSwappingRef = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [renamingTrainerId, setRenamingTrainerId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const lastCollapsedRef = useRef<Record<string, boolean> | null>(null);

  const anyNoncombatantHasStatus = noncombatants?.some((mon: any) => mon.status) ?? false;

  const filteredNoncombatants = useMemo(() => {
    const filterValue = trainerFilter.trim().toLowerCase();
    if (!filterValue) return visibleNoncombatants;

    return visibleNoncombatants.filter((mon: any) => {
      const trainerName =
        typeof getTrainerNameById === "function"
          ? getTrainerNameById(mon.trainerId)
          : mon.trainerId ?? "â€”";
      return String(trainerName ?? "").toLowerCase().includes(filterValue);
    });
  }, [visibleNoncombatants, trainerFilter, getTrainerNameById]);

  useEffect(() => {
    trainerFilterRef.current = trainerFilter;
  }, [trainerFilter]);

  // ✅ Group by trainer (include trainers with zero mons)
  const grouped = useMemo(() => {
    const map = new Map<string, { trainerId: string | null; trainerName: string; mons: any[] }>();

    const showEmptyTrainers = trainerFilter.trim() === "" && swappingTrainerId === null;

    if (showEmptyTrainers) {
      for (const t of trainers) {
        if (!t?.id || !t?.name) continue;
        map.set(t.id, { trainerId: t.id, trainerName: t.name, mons: [] });
      }
    }

    for (const mon of filteredNoncombatants) {
      const trainerId = mon.trainerId ?? null;
      const trainerName =
        typeof getTrainerNameById === "function"
          ? getTrainerNameById(trainerId)
          : trainerId ?? "—";

      const key = trainerId ?? trainerName;
      if (!map.has(String(key))) {
        map.set(String(key), { trainerId: trainerId ?? null, trainerName: trainerName || "—", mons: [] });
      }
      const entry = map.get(String(key)) as { trainerId: string | null; trainerName: string; mons: any[] };
      entry.mons.push(mon);
    }

    const entries = Array.from(map.values()).sort((a, b) => {
      if (a.trainerName === "—") return 1;
      if (b.trainerName === "—") return -1;
      return a.trainerName.localeCompare(b.trainerName);
    });

    for (const entry of entries) {
      entry.mons.sort((m1, m2) => String(m1.name ?? "").localeCompare(String(m2.name ?? "")));
    }

    return entries; // [ { trainerId, trainerName, mons }, ... ]
  }, [filteredNoncombatants, getTrainerNameById, trainers, trainerFilter, swappingTrainerId]);

  const groupKeysSig = useMemo(
    () => grouped.map((g) => g.trainerId ?? g.trainerName).join("|"),
    [grouped]
  );

  useEffect(() => {
    if (swappingTrainerId && !wasSwappingRef.current) {
      lastTrainerFilterRef.current = trainerFilterRef.current;
      const trainerName =
        typeof getTrainerNameById === "function"
          ? getTrainerNameById(swappingTrainerId)
          : swappingTrainerId;
      setTrainerFilter(String(trainerName ?? "").trim());
      lastCollapsedRef.current = collapsed;
      setCollapsed((prev) => {
        const next: Record<string, boolean> = { ...prev };
        for (const g of grouped) {
          const key = g.trainerId ?? g.trainerName;
          next[key] = key !== swappingTrainerId;
        }
        return next;
      });
    } else if (!swappingTrainerId && wasSwappingRef.current) {
      setTrainerFilter(lastTrainerFilterRef.current || "");
      if (lastCollapsedRef.current) {
        setCollapsed(lastCollapsedRef.current);
      }
    }
    wasSwappingRef.current = !!swappingTrainerId;
  }, [swappingTrainerId, getTrainerNameById, grouped, collapsed]);
  


  // When the group list changes (e.g. swap mode filter), default all to expanded
  // When the group list changes (e.g. swap mode filter), default missing groups to expanded.
// Guarded so it doesn't trigger an infinite render loop.
  useEffect(() => {
    setCollapsed((prev) => {
      const names = grouped.map((g) => g.trainerId ?? g.trainerName);
      const nameSet = new Set(names);

    let changed = false;
    const next: Record<string, boolean> = { ...prev };

    // Add missing keys (default expanded = false)
    for (const name of names) {
      if (next[name] === undefined) {
        next[name] = false;
        changed = true;
      }
    }

    // Remove keys that no longer exist
    for (const k of Object.keys(next)) {
      if (!nameSet.has(k)) {
        delete next[k];
        changed = true;
      }
    }

    return changed ? next : prev;
  });
}, [groupKeysSig]);

  useEffect(() => {
    if (drawerState !== "closed") return;
    setCollapsed((prev) => {
      let changed = false;
      const next: Record<string, boolean> = { ...prev };
      for (const g of grouped) {
        const key = g.trainerId ?? g.trainerName;
        if (!next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [drawerState, grouped]);

  const toggleGroup = (groupKey: string) => {
    setCollapsed((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  async function handleSync() {
    setSyncError(null);
    setSyncMessage(null);
    setSyncing(true);
    try {
      setSyncMessage((await onSyncFromNotion()) ?? null);
    } catch (err: any) {
      setSyncError(err?.message ?? "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const allCollapsed =
    grouped.length > 0 &&
    grouped.every((g) => collapsed[g.trainerId ?? g.trainerName]);

  const toggleAllGroups = () => {
    const nextValue = !allCollapsed;
    setCollapsed((prev) => {
      const next: Record<string, boolean> = { ...prev };
      for (const g of grouped) {
        const key = g.trainerId ?? g.trainerName;
        next[key] = nextValue;
      }
      return next;
    });
  };

  // ✅ We still need the original idx because your update/remove functions use array index
  const getGlobalIndex = (mon: any) => {
    // Prefer stable id if you have one
    if (mon?.uid) {
      const byUid = noncombatants.findIndex((m: any) => m?.uid === mon.uid);
      if (byUid !== -1) return byUid;
    }
    if (mon?.id) {
      const byId = noncombatants.findIndex((m: any) => m?.id === mon.id);
      if (byId !== -1) return byId;
    }
  
    // Fallback: match by (trainerId + name + level) which is usually unique enough for now
    return noncombatants.findIndex((m: any) =>
      (m?.trainerId ?? null) === (mon?.trainerId ?? null) &&
      String(m?.name ?? "") === String(mon?.name ?? "") &&
      Number(m?.level ?? 0) === Number(mon?.level ?? 0)
    );
  };

  const getStableKey = (mon: any) =>
    String(
      mon?.uid ??
        mon?.notionId ??
        mon?.id ??
        `${mon?.trainerId ?? "none"}:${mon?.name ?? "unknown"}:${mon?.level ?? 0}`
    );

  const emptyNoncombatant = {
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
  

  return <div className="reserve-panel" hidden={drawerState === "closed"}>
    {drawerState !== "closed" && <div>
      <div className="roster-tools"><button aria-label="Close reserves" onClick={() => { setDrawerState("closed"); props.setSwappingCombatantIndex(null); }}>← Initiative</button>
        <button onClick={() => setShowAddModal(true)}>+ Add Noncombatant</button>
        <button onClick={onOpenAddTrainer}>+ Add Trainer</button></div>
      <div className="reserve-toolbar"><input aria-label="Filter by trainer" placeholder="Filter by trainer..." value={trainerFilter} onChange={e=>setTrainerFilter(e.target.value)}/>
        <button onClick={toggleAllGroups}>{allCollapsed ? "Expand all" : "Collapse all"}</button>
        <button onClick={handleSync} disabled={syncing}>{syncing ? "Syncing…" : "Sync From Notion"}</button></div>
      {syncError && <p role="alert">{syncError}</p>}{syncMessage && <p role="status">{syncMessage}</p>}
      {swappingCombatantIndex !== null && <p>Choose a reserve for {combatants[swappingCombatantIndex]?.name}.</p>}
      {grouped.map(({trainerId, trainerName, mons}) => {
        const key = trainerId ?? trainerName;
        const eligible = mons.filter((mon: any) => mon.totalStats.HP > 0);
        const trainer = trainers.find((t:any)=>t.id===trainerId);
        return <section className="reserve-group" key={key}>
          <div className="reserve-toolbar"><button aria-expanded={!collapsed[key]} onClick={()=>toggleGroup(key)}>{collapsed[key] ? "▸" : "▾"} {trainerName} ({mons.length})</button>
          {swappingCombatantIndex === null && eligible.length > 1 && <button
            onClick={() => onPromoteReserves(eligible.map((mon: any) => mon.uid))}
            aria-label={"Add all ready " + trainerName + " reserves to initiative"}>Add {eligible.length} to initiative</button>}
          {trainer && <details><summary>Trainer settings</summary><div className="reserve-toolbar">
            {renamingTrainerId===trainerId ? <><input aria-label="Trainer name" value={renameValue} onChange={e=>setRenameValue(e.target.value)}/>
              <button onClick={()=>{if(renameValue.trim()){onRenameTrainer(trainerId,renameValue.trim());setRenamingTrainerId(null);}}}>Save</button><button onClick={()=>setRenamingTrainerId(null)}>Cancel</button></> :
              <button onClick={()=>{setRenameValue(trainerName);setRenamingTrainerId(trainerId);}}>Rename</button>}
            <label>Notion ID <input placeholder="Notion Trainer ID" value={trainer.notionId ?? ""} onChange={e=>onUpdateTrainerNotionId(trainerId,e.target.value)}/></label>
            <button onClick={()=>setConfirmation({title:"Delete "+trainerName+"?",message:"Remove this trainer from the campaign.",action:"Delete trainer",apply:()=>onDeleteTrainer(trainerId)})}>Delete trainer</button>
          </div></details>}</div>
          {!collapsed[key] && mons.map((mon:any)=>{
            const idx=getGlobalIndex(mon);
            return <article key={getStableKey(mon)} className="reserve-member"><header><SpeciesIcon name={mon.speciesName || mon.name} types={mon.types}/><strong>{mon.name}</strong><TypeBadges types={mon.types}/>
              <button aria-label={"Edit "+mon.name} onClick={()=>setEditingUid(mon.uid)}>Edit</button></header>
              <ReferenceButton kind="species" name={mon.speciesName || mon.name}>Species</ReferenceButton>
              {mon.ability && <AbilityEffect name={mon.ability}/>}
              {mon.moves?.length > 0 && <div className="reserve-moves" aria-label={mon.name + " moves"}>
                {mon.moves.map((move: string) => <ReferenceButton key={move} kind="move" name={move}/>)}
              </div>}
              <div className="reserve-toolbar">{(["HP","PP"] as const).map(kind=><span key={kind}>{kind} <Points label={kind} name={mon.name} value={mon.totalStats[kind]} max={mon.totalStats["max"+kind]} change={n=>(kind==="HP"?updateNoncombatantHP:updateNoncombatantPP)(idx,n)}/></span>)}</div>
              <StatusControl name={mon.name} status={mon.status} change={(s,n)=>updateNoncombatantStatus(idx,s,n)}/>
              <div className="panel-actions">{swappingCombatantIndex !== null ? <button onClick={()=>handleSwap(mon)}>Swap in {mon.name}</button> :
              <button disabled={mon.totalStats.HP<=0} onClick={()=>onPromoteReserves([mon.uid])}>Promote {mon.name}</button>}
              <button aria-label={"Remove "+mon.name} onClick={()=>removeNoncombatant(idx)}>Remove</button></div></article>;
          })}
        </section>;
      })}
      <details className="reserve-cleanup"><summary>Cleanup</summary><button onClick={()=>setConfirmation({title:"Purge unassigned Pokémon?",message:"Remove Pokémon without a trainer from the campaign.",action:"Purge",apply:onPurgeUnassignedPokemon})}>Purge Unassigned Pokémon</button></details>
          {confirmation && <ConfirmAction title={confirmation.title} message={confirmation.message} action={confirmation.action}
            onCancel={()=>setConfirmation(null)} onConfirm={()=>{confirmation.apply();setConfirmation(null);}}/>}
          {showAddModal && (
            <EditCombatantModal
              isOpen={true}
              onClose={() => setShowAddModal(false)}
              combatant={emptyNoncombatant}
              context="noncombatant"
              mode="add"
              onConfirm={(newMon: any) => {
                addNoncombatant({
                  ...newMon,
                  status: newMon?.status ?? null,
                });
                setShowAddModal(false);
              }}
              trainers={trainers}
              onAddTrainer={onAddTrainer}
              combatants={combatants}
              applyDamage={applyDamage}
              stabMultiplier={stabMultiplier}
              effectivityScaling={effectivityScaling}
              onFlashDamage={onFlashDamage}
              weather={weather}
              onLogHistory={onLogHistory}
            />
          )}

          {editingNoncombatant && (
            <EditCombatantModal
              isOpen={true}
              onClose={() => setEditingUid(null)}
              combatant={editingNoncombatant}
              context="noncombatant"
              onConfirm={(updatedMon: any) => {
                editNoncombatant(updatedMon);
                setEditingUid(null);
              }}
              onDuplicate={(duplicateMon: any) => {
                addNoncombatant(duplicateMon);
                setEditingUid(null);
              }}
              trainers={trainers}
              onAddTrainer={onAddTrainer}
              combatants={combatants}
              applyDamage={applyDamage}
              stabMultiplier={stabMultiplier}
              effectivityScaling={effectivityScaling}
              onFlashDamage={onFlashDamage}
              weather={weather}
              onLogHistory={onLogHistory}
            />
          )}
    </div>}
  </div>;
}



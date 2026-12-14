import { InlineField, CombatantBuildFields, VolatileStatuses } from "./InlineCombatantFields";
import { useAllAbilities } from "@/lib/useAllAbilities";
import { AbilityAtAction } from "@/components/AbilityNotice";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Layers3, Plus } from "lucide-react";
import { effectiveSpeed } from "@/lib/encounterOrder";
import { useAllMoves } from "@/lib/useAllMoves";
import DamageCalculator, { type WeatherState } from "./modals/DamageCalculatorModal";
import { MoveReferenceContent } from "./references/ReferenceContent";
import { ReferenceButton } from "./references/ReferenceNavigation";

import { EditablePoints, TypeBadges, AbilityEffect, StatusControl } from "./ParticipantControls";
import { calculateModifiedStat } from "@/lib/calculateModifiedStat";

import { SpeciesIcon, TypeGlyph } from "./SpeciesIcon";
import { ArrowLeftRight, Crosshair, UserMinus, Clock3, TrendingUp, ScanSearch, Swords } from "lucide-react";

type Member = {
  uid: string; name: string; speciesName?: string; item?: string; level?: number; trainerId?: string; types?: string[]; moves?: string[];
  ability?: string; status?: { name: string; turns?: number }; secondaryStatuses?: { name: string; turns?: number }[];
  totalStats: Record<string, number>; stageModifiers?: Record<string, number>;
  isBoss?: boolean; isMinion?: boolean; priority?: number;
};
type Props = {
  undo?: ()=>void;
  members: Member[]; activeIndex: number; taken: number[]; reserveCount: number;
  trainerName: (id: string) => string; add: () => void; reserves: () => void;
  edit: (uid: string, patch: Record<string, unknown>) => void;
  duplicate: (uid: string) => void;
  addTrainer: (name:string)=>string;
  trainers: {id:string; name:string}[]; directDamage: (index: number) => void;
  damaged: number[]; round: number; next: () => void; reservePanel: React.ReactNode; reservesOpen: boolean;
  points: (index: number, kind: "HP" | "PP", value: number) => void;
  acted: (id: string, checked: boolean) => void; swap: (index: number) => void; remove: (index: number) => void;
  stage: (id: string, stat: string, delta: number) => void; status: (index: number, name: string, turns: number) => void;
  weather: WeatherState; stabMultiplier: number; effectivityScaling: string;
  applyDamage: (hits: {index: number; damage: number}[]) => void;
  flash: (indices: number[]) => void; log: (entry: {title: string; lines: string[]}) => void;
};

function speedIndicator(member: Member) {
  const speed = effectiveSpeed(member);
  const others = ["Attack","Defense","SpecialAttack","SpecialDefense"].map(stat =>
    calculateModifiedStat(member.totalStats[stat] ?? 0, member.stageModifiers?.[stat] ?? 0));
  if (others.every(value => value === speed)) return "";
  if (speed >= Math.max(...others)) return " ↑";
  if (speed <= Math.min(...others)) return " ↓";
  return "";
}

function Inspection({ member, index, ...props }: Props & {member: Member; index: number}) {
  const { moves, loading, error, refreshMoves } = useAllMoves();
  const {abilities} = useAllAbilities();
  const [editingMoves, setEditingMoves] = useState(false);
  const save = (patch: Record<string,unknown>) => props.edit(member.uid, patch);
  const [moveName, selectMove] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const moveHeading = useRef<HTMLHeadingElement>(null);
  const lastMoveButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (moveName) moveHeading.current?.focus({preventScroll:true});
    else lastMoveButton.current?.focus({preventScroll:true});
  }, [moveName]);
  const moveTypes = new Map(moves.map(m=>[m.name.toLowerCase(),m.type]));
  const move = moves.find(entry => entry.name.toLowerCase() === moveName?.toLowerCase());
  const statuses = [member.status?.name, ...(member.secondaryStatuses ?? []).map(s => s.name)].filter((status): status is string => !!status);
  return <section className="deck inspection" data-move-open={moveName!==null} aria-label="Participant details">
    <header className="identity-head"><SpeciesIcon name={member.speciesName || member.name} types={member.types} editable/>
      <div className="member-kicker">{index === props.activeIndex ? "Active turn" : "Inspecting"} <span>·</span> Lv. {member.level ?? "—"}</div>
      <div className="participant-identity"><div className="participant-name" role="heading" aria-level={2}><InlineField label="Name" value={member.name} save={name=>{if(name)save({name});}}/></div>
      <InlineField label="Trainer" value={props.trainers.find(t=>t.id===member.trainerId)?.name ?? ""} display={props.trainers.find(t=>t.id===member.trainerId)?.name ?? "Unassigned"} choices={props.trainers.map(t=>t.name)}
        save={name=>{const trainer=props.trainers.find(t=>t.name===name);save({trainerId:trainer?.id ?? (name ? props.addTrainer(name) : null)});}}/>
      <div className="participant-actions">
        <button onClick={()=>props.swap(index)}><ArrowLeftRight/>Swap</button>
        <button onClick={()=>props.directDamage(index)} aria-keyshortcuts="D"><Crosshair/>Direct damage</button>
        <button onClick={()=>props.remove(index)}><UserMinus/>Remove</button>
      </div></div><ReferenceButton kind="species" name={member.speciesName || member.name}>{member.speciesName && member.speciesName !== member.name ? member.speciesName : "Species"}</ReferenceButton>
      <div className="tags"><TypeBadges types={member.types}/>
        {member.isBoss && <span>Boss</span>}{member.isMinion && <span>Minion</span>}
        {statuses.map(s => <ReferenceButton key={s} kind="status" name={s} className="reference-link status-tag"/>)}</div>
    </header><div className="inspection-body">
      {moveName === null ? <>
        <div className="readouts">
          {(["HP","PP"] as const).map(kind => <div key={kind}><small>{kind === "HP" ? "Health" : "Power points"}</small>
            <EditablePoints label={kind} name={member.name} value={member.totalStats[kind]} max={member.totalStats["max"+kind]}
              minion={member.isMinion} change={value => props.points(index, kind, value)}/></div>)}
          <div><small>Speed</small><strong>{effectiveSpeed(member)}</strong></div>
        </div>
        <div className="section-label">Moves <button aria-expanded={editingMoves} onClick={()=>setEditingMoves(!editingMoves)}>{editingMoves ? "Done" : "Edit moves"}</button></div>
        <div className="move-list">{member.moves?.length ? member.moves.map(name =>
          editingMoves ? <button key={name} aria-label={"Remove move "+name} onClick={()=>save({moves:member.moves?.filter(move=>move!==name)})}>{name} ×</button> :
          <button key={name} ref={node => { if (node && node.dataset.move === lastMoveButton.current?.dataset.move) lastMoveButton.current = node; }} data-move={name}
            onClick={event => { lastMoveButton.current = event.currentTarget; setNotice(""); selectMove(name); }}><TypeGlyph type={moveTypes.get(name.toLowerCase())}/><b>{name}</b>
            <small>{moveTypes.get(name.toLowerCase())}</small><ChevronRight size={15}/></button>
        ) : <p>No moves assigned.</p>}</div>
        {editingMoves && <InlineField label="Move" value="" choices={moves.filter(move=>!member.moves?.includes(move.name)).map(move=>move.name)}
          save={name=>{const move=moves.find(entry=>entry.name.toLowerCase()===name.toLowerCase());if(move && !member.moves?.includes(move.name))save({moves:[...(member.moves ?? []),move.name]});}}/>}
        <div className="participant-meta">{member.ability && <AbilityEffect name={member.ability}/>}
        <InlineField label="Ability" display={member.ability ? "Change ability" : "Add ability"} value={member.ability ?? ""} choices={abilities.map(a=>a.name)} save={ability=>save({ability:ability || null})}/>
        <InlineField label="Held item" display={member.item || "Add held item"} value={member.item ?? ""} save={item=>save({item:item || null})}/></div>
        <AbilityAtAction holder={member} categories={["Free Action","Trigger","On Status"]}/>
        <div className="stat-grid">{["Speed","Attack","Defense","SpecialAttack","SpecialDefense","Accuracy","Evasion"].map(stat => {
          const stage = member.stageModifiers?.[stat] ?? 0;
          const value = stat === "Speed" ? effectiveSpeed(member) : calculateModifiedStat(member.totalStats?.[stat] ?? 0, stage);
          return <div className="stat-control" key={stat}><span>{stat === "SpecialDefense" ? "Sp. Def" : stat === "SpecialAttack" ? "Sp. Atk" : stat} <b>{["Accuracy","Evasion"].includes(stat) ? "" : value}</b></span>
            <div><button disabled={stage <= -6} aria-label={"Decrease " + stat + " for " + member.name} onClick={() => props.stage(member.uid, stat, -1)}>−</button>
            <output data-sign={Math.sign(stage)}>{stage > 0 ? "+" : ""}{stage}</output>
            <button disabled={stage >= 6} aria-label={"Increase " + stat + " for " + member.name} onClick={() => props.stage(member.uid, stat, 1)}>+</button></div></div>;
        })}</div>
        <StatusControl name={member.name} status={member.status} change={(s,n) => props.status(index,s,n)}/>
        <VolatileStatuses statuses={member.secondaryStatuses ?? []} change={secondaryStatuses=>save({secondaryStatuses})}/>
        <CombatantBuildFields member={member} save={save} duplicate={()=>props.duplicate(member.uid)}/>
      </> : <>
        <div className="move-heading"><h3 tabIndex={-1} ref={moveHeading}>{moveName}</h3><button onClick={() => selectMove(null)}>Back to moves</button></div>
        {move ? <>
          <details className="reference" open><summary>Move reference · {move.type} / {move.category}</summary><div className="reference-body">
            <MoveReferenceContent move={move}/>
          </div></details>
          <DamageCalculator isOpen embedded compact
            combatants={props.members} moveName={move.name} defaultAttackerId={member.uid} defaultMoveType={move.type} defaultMoveCategory={move.category}
            stabMultiplier={props.stabMultiplier} effectivityScaling={props.effectivityScaling} weather={props.weather}
            applyDamage={props.applyDamage} onFlashDamage={props.flash}
            onLogHistory={entry => { props.log({...entry, title: move.name}); setNotice(move.name + " applied."); selectMove(null); }}
            onClose={() => selectMove(null)}/>
        </> : <p role="status">{loading ? "Loading moves…" : "Move reference unavailable."}
          {error && <button onClick={refreshMoves}>Retry catalog</button>}</p>}
      </>}
      <p role="status" className="apply-notice">{notice}</p>
    </div>
  </section>;
}

export default function EncounterWorkspace(props: Props) {
  const [inspectedId, inspect] = useState<string | null>(null);
  const {members, activeIndex, taken} = props;
  const activeUid = members[activeIndex]?.uid;
  useEffect(() => { inspect(null); }, [activeUid, props.round]);
  const rosterRef = useRef<HTMLElement>(null);
  const rowPositions = useRef(new Map<string, number>());
  const orderKey = JSON.stringify(members.map(member => member.uid));
  useLayoutEffect(() => {
    const current = new Map<string, number>();
    for (const row of Array.from(rosterRef.current?.querySelectorAll<HTMLElement>("[data-member-id]") ?? [])) {
      const id = row.dataset.memberId!;
      const top = row.offsetTop;
      current.set(id, top);
      const previous = rowPositions.current.get(id);
      if (previous !== undefined && previous !== top && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        row.animate([{transform: "translateY(" + (previous - top) + "px)"}, {transform: "none"}], {duration:160, easing:"ease-out"});
      }
    }
    rowPositions.current = current;
  }, [orderKey, props.reservesOpen]);
  const selected = members.find(m => m.uid === inspectedId) ?? members[activeIndex] ?? members[0];
  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('dialog[open], [role="listbox"]') ||
        (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable], .inline-editor'))) return;
      const key=event.key.toLowerCase();
      const actions:Record<string,(()=>void)|undefined>={
        z:props.undo,
        w:members.length && !props.reservesOpen ? props.next : undefined,
        a:!props.reservesOpen ? props.add : undefined,
        r:props.reservesOpen ? undefined : props.reserves,
        d:selected && !props.reservesOpen ? ()=>props.directDamage(members.indexOf(selected)) : undefined,
      };
      const action=actions[key];
      if(action){event.preventDefault();action();}
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[props,members,selected]);
  return <div className="encounter-grid">
    <section ref={rosterRef} className="deck roster" aria-label="Initiative roster">
      <header className="deck-title turn-strip"><div><small>Round <b>{props.round}</b></small><strong>{members[activeIndex]?.name ?? "Preparing encounter"}</strong></div>
        <button disabled={!members.length} aria-keyshortcuts="W" onClick={props.next}>{props.round ? "Next Turn" : "Begin Battle"} <kbd aria-hidden>W</kbd><ChevronRight aria-hidden size={16}/></button></header>
      {props.reservePanel}
      {!props.reservesOpen && <>
      <div className="roster-tools"><button onClick={props.add} aria-keyshortcuts="A"><Plus size={14}/> Add Combatant <kbd aria-hidden>A</kbd></button>
        <button onClick={props.reserves} aria-keyshortcuts="R"><Layers3 size={14}/> Reserves {props.reserveCount} <kbd aria-hidden>R</kbd></button></div>
      {members.length ? <>
        <div className="order-row column-labels"><span>Acted</span><span>Combatant</span><span>HP</span><span>SPD</span></div>
        {members.map((m,i) => <div key={m.uid} data-member-id={m.uid} className="order-row member-row" data-fainted={m.totalStats.HP <= 0} data-acted={taken.includes(i)} data-damaged={props.damaged.includes(i)} data-selected={m.uid===selected?.uid} data-active={i===activeIndex}>
          <input type="checkbox" aria-label={"Acted · " + m.name} disabled={!props.round} checked={taken.includes(i)} onChange={e=>props.acted(m.uid,e.target.checked)}/>
          <button className="member-name" aria-pressed={m.uid===selected?.uid} onClick={()=>inspect(m.uid)}><SpeciesIcon name={m.speciesName || m.name} types={m.types}/><span className="row-copy"><b>{m.name}</b><span className="row-caption"><small>{m.totalStats.HP<=0 && "Fainted · "}{i===activeIndex ? "Active turn" : taken.includes(i) ? "Acted" : props.trainerName(m.trainerId ?? "")}{m.priority ? " · Priority" : ""}{m.isBoss && " · Boss"}</small>
            <span className="row-statuses">{[m.status, ...(m.secondaryStatuses ?? [])].filter(s => s?.name).map(s =>
              <span key={s!.name} title={s!.name==="Badly Poisoned" ? "Poison counter increases at turn end" : s!.turns!=null ? "Remaining turns for "+m.name : s===m.status?"Expires at turn end":"No timer"}>
                {s!.name}{s!.name==="Badly Poisoned" ? <><TrendingUp size={11} aria-label="counter"/>{s!.turns??0}</>
                  : (s!.turns!=null || s===m.status) && <><Clock3 size={11} aria-label="turns left"/>{s!.turns??1}</>}</span>)}</span></span></span></button>
          <EditablePoints label="HP" name={m.name} value={m.totalStats.HP} max={m.totalStats.maxHP} change={n => props.points(i, "HP", n)}/>
          <span className="speed">{effectiveSpeed(m)}{speedIndicator(m)}{members.some(other=>other.uid!==m.uid && effectiveSpeed(other)===effectiveSpeed(m)) && <small>tie</small>}</span>
        </div>)}
      </> : <div className="empty-roster"><Swords size={28}/><h2>No combatants yet</h2><p>Add a combatant or bring one in from reserves.</p></div>}
      </>}
    </section>
    {selected ? <Inspection key={JSON.stringify([selected.uid, activeUid, props.round])} {...props} member={selected} index={members.indexOf(selected)}/>
      : <section className="deck inspection">
        <p className="empty-roster"><ScanSearch size={28}/>Select a combatant to inspect its moves and stats.</p></section>}
  </div>;
}


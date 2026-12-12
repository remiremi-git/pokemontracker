import { AbilityAtAction } from "@/components/AbilityNotice";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Layers3, Plus, Zap } from "lucide-react";
import { effectiveSpeed } from "@/lib/encounterOrder";
import { useAllMoves } from "@/lib/useAllMoves";
import DamageCalculator, { type WeatherState } from "./modals/DamageCalculatorModal";
import { renderTextWithLinks } from "./modals/MoveDetailsModal";

import { EditablePoints, TypeBadges, AbilityEffect, StatusControl } from "./ParticipantControls";
import { calculateModifiedStat } from "@/lib/calculateModifiedStat";

type Member = {
  uid: string; name: string; speciesName?: string; item?: string; level?: number; trainerId?: string; types?: string[]; moves?: string[];
  ability?: string; status?: { name: string; turns?: number }; secondaryStatuses?: { name: string; turns?: number }[];
  totalStats: Record<string, number>; stageModifiers?: Record<string, number>;
  isBoss?: boolean; isMinion?: boolean; priority?: number;
};
type Props = {
  members: Member[]; activeIndex: number; taken: number[]; reserveCount: number;
  trainerName: (id: string) => string; add: () => void; reserves: () => void;
  edit: (index: number) => void; directDamage: (index: number) => void;
  damaged: number[]; round: number; next: () => void; reservePanel: React.ReactNode; reservesOpen: boolean;
  points: (index: number, kind: "HP" | "PP", value: number) => void;
  acted: (id: string, checked: boolean) => void; swap: (index: number) => void; remove: (index: number) => void;
  stage: (id: string, stat: string, delta: number) => void; status: (index: number, name: string, turns: number) => void;
  volatile: (index: number) => void; weather: WeatherState; stabMultiplier: number; effectivityScaling: string;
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
  const [moveName, selectMove] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const moveHeading = useRef<HTMLHeadingElement>(null);
  const lastMoveButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (moveName) moveHeading.current?.focus({preventScroll:true});
    else lastMoveButton.current?.focus({preventScroll:true});
  }, [moveName]);
  const move = moves.find(entry => entry.name.toLowerCase() === moveName?.toLowerCase());
  const statuses = [member.status?.name, ...(member.secondaryStatuses ?? []).map(s => s.name)].filter(Boolean);
  return <section className="deck inspection" aria-label="Participant details">
    <header className="identity-head">
      <div className="member-kicker">{index === props.activeIndex ? "Active turn" : "Inspecting"} <span>·</span> Lv. {member.level ?? "—"}</div>
      <h2>{member.name}</h2>{member.speciesName && member.speciesName !== member.name && <small>{member.speciesName}</small>}
      <div className="tags"><TypeBadges types={member.types}/>
        {member.isBoss && <span>Boss</span>}{member.isMinion && <span>Minion</span>}
        {statuses.map(s => <span key={s} className="status-tag">{s}</span>)}</div>
    </header><div className="inspection-body">
      {moveName === null ? <>
        <div className="readouts">
          {(["HP","PP"] as const).map(kind => <div key={kind}><small>{kind === "HP" ? "Health" : "Power points"}</small>
            <EditablePoints label={kind} name={member.name} value={member.totalStats[kind]} max={member.totalStats["max"+kind]}
              minion={member.isMinion} change={value => props.points(index, kind, value)}/></div>)}
          <div><small>Speed</small><strong>{effectiveSpeed(member)}</strong></div>
        </div>
        <div className="section-label">Moves <span>{member.moves?.length ?? 0}</span></div>
        <div className="move-list">{member.moves?.length ? member.moves.map(name =>
          <button key={name} ref={node => { if (node && node.dataset.move === lastMoveButton.current?.dataset.move) lastMoveButton.current = node; }} data-move={name}
            onClick={event => { lastMoveButton.current = event.currentTarget; setNotice(""); selectMove(name); }}><Zap size={16}/><b>{name}</b>
            <small>{moves.find(m => m.name.toLowerCase() === name.toLowerCase())?.type}</small><ChevronRight size={15}/></button>
        ) : <p>No moves assigned.</p>}</div>
        {member.ability && <AbilityEffect name={member.ability}/>}
        {member.item && <p>Held item · {member.item}</p>}
        <AbilityAtAction holder={member} categories={["On Stat Change","Free Action","Trigger","On Status"]}/>
        <div className="stat-grid">{["Speed","Attack","Defense","SpecialAttack","SpecialDefense","Accuracy","Evasion"].map(stat => {
          const stage = member.stageModifiers?.[stat] ?? 0;
          const value = stat === "Speed" ? effectiveSpeed(member) : calculateModifiedStat(member.totalStats?.[stat] ?? 0, stage);
          return <div className="stat-control" key={stat}><span>{stat.replace("Special","Sp. ")} <b>{["Accuracy","Evasion"].includes(stat) ? "" : value}</b></span>
            <div><button disabled={stage <= -6} aria-label={"Decrease " + stat + " for " + member.name} onClick={() => props.stage(member.uid, stat, -1)}>−</button>
            <output data-sign={Math.sign(stage)}>{stage > 0 ? "+" : ""}{stage}</output>
            <button disabled={stage >= 6} aria-label={"Increase " + stat + " for " + member.name} onClick={() => props.stage(member.uid, stat, 1)}>+</button></div></div>;
        })}</div>
        <StatusControl name={member.name} status={member.status} change={(s,n) => props.status(index,s,n)}/>
        <button onClick={() => props.volatile(index)}>Volatile statuses{member.secondaryStatuses?.length ? " · " + member.secondaryStatuses.map(s=>s.name+" ("+(s.turns ?? "∞")+")").join(", ") : ""}</button>
        <div className="panel-actions"><button onClick={() => props.edit(index)}>Edit combatant</button>
          <button onClick={() => props.directDamage(index)}>Direct damage</button><button onClick={() => props.swap(index)}>Swap</button><button onClick={() => props.remove(index)}>Remove</button></div>
      </> : <>
        <div className="move-heading"><h3 tabIndex={-1} ref={moveHeading}>{moveName}</h3><button onClick={() => selectMove(null)}>Back to moves</button></div>
        {move ? <>
          <details className="reference" open><summary>Move reference · {move.type} / {move.category}</summary><div className="reference-body">
            <div className="move-meta">PP {move.ppCost ?? "—"} {renderTextWithLinks(move.range)}</div>
            {renderTextWithLinks(move.effect)}
            {[move.tier1, move.tier2, move.tier3].map((tier, i) => tier && <div key={i}><b>Tier {i + 1}</b>{renderTextWithLinks(tier)}</div>)}
            {move.tags?.length > 0 && <div>{renderTextWithLinks(move.tags.join(" · "))}</div>}
          </div></details>
          <DamageCalculator isOpen embedded compact
            combatants={props.members} defaultAttackerId={member.uid} defaultMoveType={move.type} defaultMoveCategory={move.category}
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
  return <div className="encounter-grid">
    <section ref={rosterRef} className="deck roster" aria-label="Initiative roster">
      <header className="deck-title turn-strip"><div><small>Round {props.round}</small><strong>{members[activeIndex]?.name ?? "Preparing encounter"}</strong></div>
        <button disabled={!members.length} onClick={props.next}>{props.round ? "Next Turn" : "Begin Battle"}</button></header>
      {props.reservePanel}
      {!props.reservesOpen && <>
      <div className="roster-tools"><button onClick={props.add}><Plus size={14}/> Add Combatant</button>
        <button onClick={props.reserves}><Layers3 size={14}/> Reserves {props.reserveCount}</button></div>
      {members.length ? <>
        <div className="order-row column-labels"><span>Acted</span><span>Combatant</span><span>HP</span><span>SPD</span></div>
        {members.map((m,i) => <div key={m.uid} data-member-id={m.uid} className="order-row member-row" data-damaged={props.damaged.includes(i)} data-selected={m.uid===selected?.uid} data-active={i===activeIndex}>
          <input type="checkbox" aria-label={"Acted · " + m.name} disabled={!props.round} checked={taken.includes(i)} onChange={e=>props.acted(m.uid,e.target.checked)}/>
          <button className="member-name" aria-pressed={m.uid===selected?.uid} onClick={()=>inspect(m.uid)}><b>{m.name}</b><small>{i===activeIndex ? "Active turn" : taken.includes(i) ? "Acted" : props.trainerName(m.trainerId ?? "")}{m.priority ? " · Priority" : ""}{m.isBoss && " · Boss"}</small>
            <span className="row-statuses">{[m.status, ...(m.secondaryStatuses ?? [])].filter(s => s?.name).map(s =>
              <span key={s!.name}>{s!.name}{s!.turns != null && " · " + s!.turns}</span>)}</span></button>
          <EditablePoints label="HP" name={m.name} value={m.totalStats.HP} max={m.totalStats.maxHP} change={n => props.points(i, "HP", n)}/>
          <span className="speed">{effectiveSpeed(m)}{speedIndicator(m)}{members.some(other=>other.uid!==m.uid && effectiveSpeed(other)===effectiveSpeed(m)) && <small>tie</small>}</span>
        </div>)}
      </> : <div className="empty-roster"><h2>No combatants yet</h2><p>Add a combatant or bring one in from reserves.</p></div>}
      </>}
    </section>
    {selected ? <Inspection key={JSON.stringify([selected.uid, activeUid, props.round])} {...props} member={selected} index={members.indexOf(selected)}/>
      : <section className="deck inspection">
        <p className="empty-roster">Select a combatant to inspect its moves and stats.</p></section>}
  </div>;
}


import { useEffect, useRef, useState } from "react";
import { Activity, Check, ChevronRight, Crosshair, Layers3, Plus, Zap } from "lucide-react";
import { effectiveSpeed } from "@/lib/encounterOrder";
import { useAllMoves } from "@/lib/useAllMoves";
import DamageCalculator, { type WeatherState } from "./modals/DamageCalculatorModal";
import { renderTextWithLinks } from "./modals/MoveDetailsModal";

type Member = {
  uid: string; name: string; level?: number; trainerId?: string; types?: string[]; moves?: string[];
  ability?: string; status?: { name: string }; secondaryStatuses?: { name: string }[];
  totalStats: Record<string, number>; stageModifiers?: Record<string, number>;
  isBoss?: boolean; isMinion?: boolean; priority?: number;
};
type Props = {
  members: Member[]; activeIndex: number; taken: number[]; reserveCount: number;
  trainerName: (id: string) => string; add: () => void; reserves: () => void;
  edit: (index: number) => void; directDamage: (index: number) => void;
  ability: (name: string) => void; weather: WeatherState; stabMultiplier: number; effectivityScaling: string;
  applyDamage: (hits: {index: number; damage: number}[]) => void;
  flash: (indices: number[]) => void; log: (entry: {title: string; lines: string[]}) => void;
};

function Health({ member }: { member: Member }) {
  const hp = member.totalStats?.HP ?? 0;
  const max = member.totalStats?.maxHP ?? 0;
  const percent = max ? Math.min(100, Math.max(0, hp / max * 100)) : 0;
  return <span className="health"><span>{hp} <small>/ {max}</small></span>
    <span className="hp-track"><i style={{width: percent + "%", backgroundColor: percent <= 25 ? "#ff977f" : undefined}} /></span></span>;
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
    <header className="deck-title"><Crosshair size={16}/> Participant details</header>
    <div className="inspection-body">
      <div className="member-kicker">{index === props.activeIndex ? "Active turn" : "Inspecting"} <span>·</span> Lv. {member.level ?? "—"}</div>
      <h2>{member.name}</h2>
      <div className="tags">{(member.types ?? []).map(type => <span key={type}>{type}</span>)}
        {member.isBoss && <span>Boss</span>}{member.isMinion && <span>Minion</span>}
        {statuses.map(s => <span key={s} className="status-tag">{s}</span>)}</div>
      {moveName === null ? <>
        <div className="readouts">
          <div><small>Health</small><Health member={member}/></div>
          <div><small>Power points</small><strong>{member.totalStats?.PP ?? 0} <small>/ {member.totalStats?.maxPP ?? 0}</small></strong></div>
          <div><small>Speed</small><strong>{effectiveSpeed(member)}</strong></div>
        </div>
        <div className="section-label">Moves <span>{member.moves?.length ?? 0}</span></div>
        <div className="move-list">{member.moves?.length ? member.moves.map(name =>
          <button key={name} ref={node => { if (node && node.dataset.move === lastMoveButton.current?.dataset.move) lastMoveButton.current = node; }} data-move={name}
            onClick={event => { lastMoveButton.current = event.currentTarget; setNotice(""); selectMove(name); }}><Zap size={16}/><b>{name}</b>
            <small>{moves.find(m => m.name.toLowerCase() === name.toLowerCase())?.type}</small><ChevronRight size={15}/></button>
        ) : <p>No moves assigned.</p>}</div>
        {member.ability && <button className="ability-link" onClick={() => props.ability(member.ability!)}>Ability · {member.ability}</button>}
        <div className="panel-actions"><button onClick={() => props.edit(index)}>Edit combatant</button>
          <button onClick={() => props.directDamage(index)}>Direct damage</button></div>
      </> : <>
        <div className="move-heading"><h3 tabIndex={-1} ref={moveHeading}>{moveName}</h3><button onClick={() => selectMove(null)}>Back to moves</button></div>
        {move ? <>
          <details className="reference"><summary>Move reference · {move.type} / {move.category}</summary>
            <p>PP {move.ppCost ?? "—"} · {move.range}</p>
            {renderTextWithLinks(move.effect)}
            {[move.tier1, move.tier2, move.tier3].map((tier, i) => tier && <div key={i}><b>Tier {i + 1}</b>{renderTextWithLinks(tier)}</div>)}
            {move.tags?.length > 0 && <p>{move.tags.join(" · ")}</p>}
          </details>
          {move.category.toLowerCase() !== "status" && <DamageCalculator isOpen embedded compact
            combatants={props.members} defaultAttackerId={member.uid} defaultMoveType={move.type} defaultMoveCategory={move.category}
            stabMultiplier={props.stabMultiplier} effectivityScaling={props.effectivityScaling} weather={props.weather}
            applyDamage={props.applyDamage} onFlashDamage={props.flash}
            onLogHistory={entry => { props.log({...entry, title: move.name}); setNotice(move.name + " applied."); selectMove(null); }}
            onClose={() => selectMove(null)}/>}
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
  const selected = members.find(m => m.uid === inspectedId) ?? members[activeIndex] ?? members[0];
  return <div className="encounter-grid">
    <section className="deck roster" aria-label="Initiative roster">
      <header className="deck-title"><Activity size={16}/> Initiative order
        <button className="add-member" onClick={props.add}><Plus size={15}/> Add Combatant</button></header>
      {members.length ? <>
        <div className="order-row column-labels" aria-hidden="true"><span>#</span><span>Combatant</span><span>HP</span><span>SPD</span></div>
        {members.map((m, i) => <button key={m.uid} className="order-row member-row" aria-pressed={m.uid === selected?.uid}
          data-active={i === activeIndex} onClick={() => inspect(m.uid)}>
          <span className="order-number">{taken.includes(i) ? <Check size={16} aria-label="Acted"/> : String(i + 1).padStart(2,"0")}</span>
          <span className="member-name"><b>{m.name}</b><small>{i === activeIndex ? "Active turn" : taken.includes(i) ? "Acted" : props.trainerName(m.trainerId ?? "")}{m.status?.name && " · " + m.status.name}{m.priority ? " · Priority" : ""}</small></span>
          <Health member={m}/><span className="speed">{effectiveSpeed(m)}</span>
        </button>)}
      </> : <div className="empty-roster"><h2>No combatants yet</h2><p>Add a combatant or bring one in from reserves.</p></div>}
      <button className="reserves" onClick={props.reserves}><Layers3 size={16}/> Reserves <b>{props.reserveCount}</b><ChevronRight size={16}/></button>
    </section>
    {selected ? <Inspection key={selected.uid} {...props} member={selected} index={members.indexOf(selected)}/>
      : <section className="deck inspection"><header className="deck-title"><Crosshair size={16}/> Participant details</header>
        <p className="empty-roster">Select a combatant to inspect its moves and stats.</p></section>}
  </div>;
}


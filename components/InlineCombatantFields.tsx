import {useId, useState} from "react";
import {useAllNatures} from "@/lib/useAllNatures";
import {buildNatureMap, applyNatureToBaseStats} from "@/lib/natureUtils";
import computeDerivedStats from "@/lib/computeDerivedStats";
import {POKEMON_TYPES} from "@/lib/damageRules";

export function InlineField({label, value, save, choices, display, numeric}: {
  label: string; value: string; save: (value:string)=>void; choices?: string[];
  display?: string; numeric?: boolean;
}) {
  const list = useId();
  const [draft,setDraft] = useState<string|null>(null);
  if (draft === null) return <button type="button" className="inline-field" aria-label={"Edit " + label}
    onClick={()=>setDraft(value)}>{display ?? (value || "Add " + label.toLowerCase())}</button>;
  return <form className="inline-editor" onSubmit={e=>{e.preventDefault();save(draft.trim());setDraft(null);}}
    onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setDraft(null);}}}>
    <input autoFocus aria-label={label} type={numeric ? "number" : "text"} min={numeric ? 1 : undefined}
      list={choices ? list : undefined} value={draft} onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value)}/>
    {choices && <datalist id={list}>{choices.map(choice=><option key={choice} value={choice}/>)}</datalist>}
    <button type="submit" aria-label={"Save " + label}>✓</button>
    <button type="button" onClick={()=>setDraft(null)} aria-label={"Cancel " + label}>×</button>
  </form>;
}

type BaseStats = Parameters<typeof applyNatureToBaseStats>[0];
const labels: Record<keyof BaseStats,string> = {baseHP:"HP",baseAttack:"Attack",baseDefense:"Defense",baseSpAttack:"Sp. Attack",baseSpDefense:"Sp. Defense",baseSpeed:"Speed"};
const defaults: BaseStats = {baseHP:10,baseAttack:10,baseDefense:10,baseSpAttack:10,baseSpDefense:10,baseSpeed:10};
type Build = {level?:number; baseStats?:BaseStats; nature?:string|null; types?:string[]; isBoss?:boolean; isMinion?:boolean; totalStats:Record<string,number>};

export function CombatantBuildFields({member, save, duplicate}: {member:Build;save:(patch:Partial<Build>)=>void;duplicate:()=>void}) {
  const {natures, loading} = useAllNatures();
  const [open,setOpen] = useState(false);
  const natureMap = buildNatureMap(natures);
  function update(patch:Partial<Build>) {
    const next = {...member,...patch};
    const level = next.level ?? 5;
    const multiplier = (next.isBoss ? 2 : 1) * (next.isMinion ? 3 : 1);
    const oldMultiplier = (member.isBoss ? 2 : 1) * (member.isMinion ? 3 : 1);
    const recalculates = "baseStats" in patch || "nature" in patch || "level" in patch;
    const stats = recalculates ? computeDerivedStats({level,...applyNatureToBaseStats(next.baseStats ?? defaults,next.nature,natureMap)}) : member.totalStats;
    const maxHP = recalculates ? stats.maxHP * multiplier : Math.floor(stats.maxHP * multiplier / oldMultiplier);
    const maxPP = "level" in patch ? level + 15 : member.totalStats.maxPP;
    save({...patch,totalStats:{...stats,maxHP,maxPP,HP:Math.min(member.totalStats.HP,maxHP),PP:Math.min(member.totalStats.PP,maxPP)}});
  }
  return <details className="participant-advanced" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Advanced</summary>
    {open && <div className="advanced-fields">
      <button type="button" aria-pressed={!!member.isBoss} onClick={()=>update({isBoss:!member.isBoss,isMinion:false})}>Boss ×2 HP</button>
      <button type="button" aria-pressed={!!member.isMinion} onClick={()=>update({isMinion:!member.isMinion,isBoss:false})}>Minion group ×3 HP</button>
      <button type="button" onClick={duplicate}>Duplicate combatant</button>
      {member.nature && !natureMap.has(member.nature) && <small>Nature data is unavailable for {member.nature}.</small>}
      <InlineField label="Level" value={String(member.level ?? 5)} display={"Level "+(member.level ?? 5)} numeric save={value=>{if(Number(value)>=1)update({level:Number(value)});}}/>
      <InlineField label="Nature" value={member.nature ?? ""} choices={natures.map(n=>n.name)}
        display={member.nature || (loading ? "Loading natures…" : "Set nature")}
        save={value=>{if(!value || natureMap.has(value))update({nature:value || null});}}/>
      {Object.entries(labels).map(([key,label])=>{
        const stat=key as keyof BaseStats;
        const base=member.baseStats ?? defaults;
        return <InlineField key={key} label={"Base "+label} value={String(base[stat])} display={label+" "+base[stat]} numeric
          save={value=>{if(Number(value)>=1)update({baseStats:{...base,[stat]:Number(value)}});}}/>;
      })}
      <div className="type-edit" aria-label="Types">{POKEMON_TYPES.map(type=>{
        const current=member.types ?? [];
        const selected=current.includes(type);
        return <button key={type} aria-pressed={selected} disabled={selected && current.length===1}
          onClick={()=>save({types:selected ? current.filter(entry=>entry!==type) : [...current,type]})}>{type}</button>;
      })}</div>
    </div>}
  </details>;
}

const volatileStatuses = ["Confused","Cursed","Embargoed","Flinched","Identified","Immobilized","Infatuated",
  "Slowed","Trapped","Grabbed","Bleeding","Frightened","Weakened"];
type Status = {name:string;turns?:number};
export function VolatileStatuses({statuses, change}: {statuses:Status[];change:(next:Status[])=>void}) {
  const [adding,setAdding]=useState(false);
  return <div className="volatile-inline">
    {statuses.map(status=><div className="volatile-chip" key={status.name}>
      {status.name}{status.turns !== undefined && status.name!=="Flinched" && <InlineField label={status.name+" turns"}
        value={String(status.turns)} numeric save={value=>{if(Number(value)>=1)change(statuses.map(s=>s.name===status.name ? {...s,turns:Number(value)} : s));}}/>}
      <button type="button" aria-label={"Remove "+status.name} onClick={()=>change(statuses.filter(s=>s.name!==status.name))}>×</button>
    </div>)}
    {adding ? <select autoFocus aria-label="Add volatile status" value="" onBlur={()=>setAdding(false)} onChange={event=>{
      const name=event.target.value;
      change([...statuses,{name, turns:["Identified","Grabbed"].includes(name) ? undefined : name==="Flinched" ? 1 : 3}]);
      setAdding(false);
    }}><option value="" disabled>Choose volatile status</option>{volatileStatuses.filter(name=>!statuses.some(s=>s.name===name)).map(name=><option key={name}>{name}</option>)}</select>
    : <button type="button" onClick={()=>setAdding(true)}>+ Volatile status</button>}
  </div>;
}

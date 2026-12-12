import {ReferenceText} from "./ReferenceText";
import {ReferenceButton} from "./ReferenceNavigation";
import {TYPE_ICON_MAP} from "@/lib/typeicons";
import type {RuntimeMove,RuntimeAbility} from "@/packages/notion-sync/src/runtime-schema";

export function ReferenceTypes({types}: {types:string[]}) {
  return <span className="type-badges">{types.map(type=>TYPE_ICON_MAP[type]
    ? <img key={type} src={TYPE_ICON_MAP[type]} alt={type}/>
    : <span key={type}>{type}</span>)}</span>;
}

export function MoveReferenceContent({move}: {move:RuntimeMove}) {
  return <div className="reference-content">
    <div className="reference-facts"><ReferenceTypes types={[move.type]}/><span>{move.category}</span><span>PP {move.ppCost ?? "—"}</span>
      <ReferenceText value={move.range}/></div>
    {!!move.tags?.length && <ReferenceText value={move.tags.join(" · ")}/>}
    <ReferenceText value={move.effect}/>
    {[move.tier1,move.tier2,move.tier3].map((tier,index)=>tier && <div key={index}>
      <strong>Tier {index+1} · {["9 or lower","10–14","15 or higher"][index]}</strong><ReferenceText value={tier}/>
    </div>)}
  </div>;
}

export function AbilityReferenceContent({ability}: {ability:RuntimeAbility}) {
  return <div className="reference-content"><small>{ability.category}</small><ReferenceText value={ability.effect}/></div>;
}

export function CombatantReferences({member}: {member:{name:string;speciesName?:string;ability?:string;status?:{name:string}|null;secondaryStatuses?:{name:string}[]}}) {
  return <div className="reference-facts combatant-references">
    <ReferenceButton kind="species" name={member.speciesName || member.name}>Species</ReferenceButton>
    {member.ability && <ReferenceButton kind="ability" name={member.ability}/>}
    {[...new Set([member.status?.name,...(member.secondaryStatuses ?? []).map(s=>s.name)].filter((name):name is string=>!!name))].map(name=>
      <ReferenceButton key={name} kind="status" name={name}/>)}
  </div>;
}

"use client";

import {useState, type ReactNode} from "react";
import {useAllMoves} from "@/lib/useAllMoves";
import {useAllAbilities} from "@/lib/useAllAbilities";
import {abilityCatalog} from "@/lib/catalogClient";
import {resolveStatusName, statusNotes, volatileStatuses} from "@/lib/referenceStatus";
import { SpeciesIcon } from "../SpeciesIcon";
import species from "@/data/pokemon_stats_genV.json";
import {ConsoleDialog, DialogHeading} from "../modals/ConsoleDialog";
import {ReferenceButton, ReferenceNavigation, type ReferenceKind, type ReferenceTarget} from "./ReferenceNavigation";
import {AbilityReferenceContent, MoveReferenceContent, ReferenceTypes} from "./ReferenceContent";

const normalize = (value:string) => value.trim().toLowerCase();
const statLabels:Record<string,string> = {baseHP:"HP",baseAttack:"Attack",baseDefense:"Defense",baseSpAttack:"Sp. Attack",baseSpDefense:"Sp. Defense",baseSpeed:"Speed"};

function ReferenceDetails({target}: {target:ReferenceTarget}) {
  const moves = useAllMoves();
  const abilities = useAllAbilities();
  const name = normalize(target.name);
  if (target.kind === "move" || target.kind === "ability") {
    const catalog = target.kind === "move" ? moves : abilities;
    const move = target.kind === "move" ? moves.moves.find(entry=>normalize(entry.name)===name) : undefined;
    const ability = target.kind === "ability" ? abilities.abilities.find(entry=>normalize(entry.name)===name) : undefined;
    return <>
      {catalog.source && catalog.source !== "notion" && <p className="reference-source">{catalog.source === "bundled" ? "Bundled catalog" : "Last available catalog"}</p>}
      {move ? <MoveReferenceContent move={move}/> : ability ? <AbilityReferenceContent ability={ability}/> :
        <p role="status">{catalog.loading ? "Loading reference…" : "Reference unavailable."}</p>}
      {catalog.error && <button type="button" onClick={()=>target.kind==="move" ? moves.refreshMoves() : abilityCatalog.load(true)}>Retry catalog</button>}
    </>;
  }
  if (target.kind === "status") {
    const status = resolveStatusName(target.name);
    return <div className="reference-content">
      {status && <small>{Object.hasOwn(volatileStatuses,status) ? "Volatile status" : "Primary status"}</small>}
      <p>{status && statusNotes[status] || "The tracker records this status and counts down any assigned duration. Resolve its other effects at the table."}</p>
      {target.source && <a href={target.source} target="_blank" rel="noreferrer">Open source in Notion</a>}
    </div>;
  }
  const entry = species.find(entry=>normalize(entry.name)===name) ??
    species.find(entry=>normalize(entry.name)===normalize(target.name.split(" (")[0]));
  if (!entry) return <p>Species data is unavailable for {target.name}.</p>;
  return <div className="reference-content">
    <div className="reference-facts"><SpeciesIcon name={entry.name} types={entry.types} editable/><ReferenceTypes types={entry.types}/></div>
    <dl className="reference-stats">{Object.entries(entry.baseStats).map(([stat,value])=><div key={stat}>
      <dt>{statLabels[stat]}</dt><dd>{Math.round(value*10)}</dd>
    </div>)}</dl>
    <p>{entry.height} m · {entry.weight} kg</p>
  </div>;
}

function SearchReferences() {
  const moves=useAllMoves();
  const abilities=useAllAbilities();
  const [kind,setKind]=useState<ReferenceKind>("move");
  const [query,setQuery]=useState("");
  const names = {
    move:moves.moves.map(move=>move.name), ability:abilities.abilities.map(ability=>ability.name),
    species:species.map(entry=>entry.name), status:Object.keys(statusNotes),
  }[kind].filter(name=>normalize(name).includes(normalize(query))).sort((a,b)=>a.localeCompare(b));
  const catalog = kind==="move" ? moves : kind==="ability" ? abilities : null;
  return <>
    <div className="reference-search"><input autoFocus aria-label="Search references" placeholder="Search references" value={query} onChange={event=>setQuery(event.target.value)}/>
      <select aria-label="Reference category" value={kind} onChange={event=>setKind(event.target.value as ReferenceKind)}>
        <option value="move">Moves</option><option value="ability">Abilities</option><option value="species">Species</option><option value="status">Statuses</option>
      </select></div>
    {catalog?.error && <button type="button" onClick={()=>kind==="move" ? moves.refreshMoves() : abilityCatalog.load(true)}>Retry catalog</button>}
    {names.length ? <ul className="reference-results">{names.slice(0,60).map(name=><li key={name}><ReferenceButton kind={kind} name={name}/></li>)}</ul>
      : <p role="status">{catalog?.loading ? "Loading catalog…" : "No matching references."}</p>}
    {names.length > 60 && <small>Showing 60 of {names.length}. Search to narrow the results.</small>}
  </>;
}

export function ReferenceLibrary({children}: {children:ReactNode}) {
  const [stack,setStack]=useState<Array<ReferenceTarget|"library">>([]);
  const close = () => setStack(previous=>previous.slice(0,-1));
  return <ReferenceNavigation.Provider value={target=>setStack(previous=>[...previous,target])}>
    <div className="reference-root">
      {children}
      {stack.map((target,index)=>{
        const title=target==="library" ? "References" : target.name;
        return <ConsoleDialog key={index} title={title} kind="reference" size="medium" onClose={close}>
          <div className="reference-heading"><DialogHeading>{title}</DialogHeading><button type="button" onClick={close}>Close</button></div>
          {target==="library" ? <SearchReferences/> : <ReferenceDetails target={target}/>}
        </ConsoleDialog>;
      })}
    </div>
  </ReferenceNavigation.Provider>;
}

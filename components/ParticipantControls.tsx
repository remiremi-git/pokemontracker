import { useId, useState } from "react";
import { useAllAbilities } from "@/lib/useAllAbilities";
import { TYPE_ICON_MAP } from "@/lib/typeicons";
import { AbilityReferenceContent } from "./references/ReferenceContent";
import { ReferenceButton } from "./references/ReferenceNavigation";
import {primaryStatuses} from "@/lib/referenceStatus";

export function TypeBadges({ types = [] }: { types?: string[] }) {
  return <span className="type-badges">{types.map(type => TYPE_ICON_MAP[type]
    ? <img key={type} src={TYPE_ICON_MAP[type]} alt={type} title={type} />
    : <span key={type}>{type}</span>)}</span>;
}

export function Points({ label, name, value, max, change }: {
  label: string; name: string; value: number; max: number; change: (n: number) => void;
}) {
  return <label className="points"><input key={value} type="number" aria-label={label + " for " + name}
    min={0} max={max} defaultValue={value} onFocus={e => e.target.select()}
    onBlur={e => {
      const number = e.currentTarget.valueAsNumber;
      const next = Number.isFinite(number) ? Math.max(0, Math.min(max, Math.trunc(number))) : value;
      e.currentTarget.value = String(next);
      if (next !== value) change(next);
    }} onKeyDown={e => {
      if (e.key === "Escape") e.currentTarget.value = String(value);
      if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
    }} /><small>/ {max}</small></label>;
}

export function EditablePoints({ label, name, value, max, change, minion }: {
  label: "HP" | "PP"; name: string; value: number; max: number; change: (n: number) => void; minion?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const percent = max > 0 ? Math.max(0, Math.min(100, value / max * 100)) : 0;
  return <div className="editable-points">
    {editing ? <input autoFocus type="number" min={0} max={max} defaultValue={value}
      aria-label={label + " for " + name} onFocus={event => event.target.select()}
      onKeyDown={event => {
        if (event.key === "Escape") event.currentTarget.value = String(value);
        if (event.key === "Escape" || event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      }}
      onBlur={event => {
        const n = event.currentTarget.valueAsNumber;
        if (Number.isFinite(n)) change(Math.min(max, Math.max(0, Math.trunc(n))));
        setEditing(false);
      }}/> :
      <button aria-label={"Edit " + label + " for " + name} onClick={() => setEditing(true)}>
        {value} <small>/ {max}</small>
      </button>}
    {label === "HP" && <><div className="hp-track" data-band={percent <= 25 ? "red" : percent <= 50 ? "yellow" : "green"}>
      <i style={{width: percent + "%"}}/></div>{minion && <small>{Math.ceil(percent / 25)} minions</small>}</>}
  </div>;
}

export function StatusControl({ name, status, change }: {
  name: string; status?: {name: string; turns?: number}; change: (name: string, turns: number) => void;
}) {
  return <div className="status-controls"><label>Status <select aria-label={"Status for " + name} value={status?.name ?? "None"}
    onChange={e => change(e.target.value, status?.turns ?? 1)}>
    {["None",...Object.keys(primaryStatuses)].map(s => <option key={s}>{s}</option>)}
  </select></label>{status && <label>Turns <input aria-label={"Status turns for " + name} type="number" min={0}
    value={status.turns ?? 1} onChange={e => { const n=e.target.valueAsNumber; if (Number.isFinite(n)) change(n > 0 ? status.name : "None", Math.max(0,Math.trunc(n))); }}/></label>}</div>;
}

export function AbilityEffect({ name }: {name: string}) {
  const { abilities, loading } = useAllAbilities();
  const ability = abilities.find(a => a.name.trim().toLowerCase() === name.trim().toLowerCase());
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="ability-wrap" onMouseEnter={() => setOpen(true)} onMouseLeave={e => {
    if (!e.currentTarget.contains(document.activeElement)) setOpen(false);
  }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
    <button className="ability-link" aria-expanded={open} aria-controls={id} onFocus={() => setOpen(true)} onClick={() => setOpen(true)}>Ability · {name}</button>
    {open && <div id={id} role="region" aria-label={name + " effect"} className="ability-effect"><b>{name}</b>
      {ability ? <AbilityReferenceContent ability={ability}/> : <p>{loading ? "Loading effect…" : "Effect unavailable."}</p>}
      <ReferenceButton kind="ability" name={name}>Open ability reference</ReferenceButton></div>}
  </div>;
}

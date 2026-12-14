import { useLayoutEffect, useRef, useState } from "react";
import { Battle, battleMatches, Change, previewReversal } from "@/lib/combatUndo";
import { ConsoleDialog, DialogHeading } from "./modals/ConsoleDialog";

type Step<T> = {before:T; after:T; changes:Change[]};

// Observe committed state so all updates in a single event (including history and
// turn effects) form one step. The checkpoint never enters campaign storage.
export function useCombatUndo<T extends Battle & {trainers: unknown}>(
  state:T, boundary:number, trainerName:(id:string)=>string
) {
  const previous = useRef({state,boundary});
  const [step,setStep] = useState<Step<T> | null>(null);
  const [preview,setPreview] = useState<Step<T> | null>(null);
  useLayoutEffect(()=>{
    const last = previous.current;
    if (last.state === state && last.boundary === boundary) return;
    previous.current = {state,boundary};
    if (last.boundary !== boundary || last.state.trainers !== state.trainers ||
        state.historyEntries.length < last.state.historyEntries.length) {
      setStep(null);
      setPreview(null);
    } else if (!battleMatches(state,last.state)) {
      const changes = previewReversal(state,last.state,trainerName);
      setStep(changes.length ? {before:last.state, after:state, changes} : null);
      setPreview(null);
    }
  },[state,boundary,trainerName]);
  return {open:step ? ()=>setPreview(step) : undefined,
    preview:preview === step ? preview : null, close:()=>setPreview(null)};
}

export function UndoPreview({changes,cancel,confirm}:{
  changes: Change[]; cancel:()=>void; confirm:()=>void;
}) {
  return <ConsoleDialog title="Undo last action" kind="history" size="medium" onClose={cancel}>
    <DialogHeading>Undo last action</DialogHeading>
    <div className="undo-changes">
      <table aria-label="Changes to reverse">
        <thead><tr><th>Change</th><th>Now</th><th>After undo</th></tr></thead>
        <tbody>{changes.map((change,i)=><tr key={i}>
          <th scope="row"><strong>{change.group}</strong><small>{change.field}</small></th>
          <td>{change.group === "History" && change.field === "Entry" && change.current.includes("\n")
            ? <details><summary className="cursor-pointer">{change.current.split("\n")[0]}</summary>
                {change.current.slice(change.current.indexOf("\n")+1)}</details>
            : change.current}</td><td>{change.restored}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="dialog-actions">
      <button autoFocus onClick={cancel}>Cancel</button>
      <button className="primary" onClick={confirm}>Confirm undo</button>
    </div>
  </ConsoleDialog>;
}

import type {ReactNode} from "react";
import type {RuntimeMove} from "@/packages/notion-sync/src/runtime-schema";
import {ConsoleDialog, DialogHeading} from "./ConsoleDialog";
import {MoveReferenceContent} from "../references/ReferenceContent";

export default function MoveDetailsModal({isOpen,onClose,move,showDamageCalcButton,onOpenDamageCalc,childrenRight}: {
  isOpen:boolean; onClose:()=>void; move:RuntimeMove|null; showDamageCalcButton?:boolean;
  onOpenDamageCalc?:()=>void; childrenRight?:ReactNode;
}) {
  if (!isOpen) return null;
  return <ConsoleDialog title={move?.name ?? "Move details"} kind="reference" size={childrenRight ? "large" : "medium"} onClose={onClose}>
    <div className="reference-heading"><DialogHeading>{move?.name ?? "Move Details"}</DialogHeading><button onClick={onClose}>Close</button></div>
    <div className={childrenRight ? "reference-split" : undefined}>
      <div>{move ? <MoveReferenceContent move={move}/> : <p role="status">Loading move reference…</p>}
      {move && showDamageCalcButton && !childrenRight && move.category.trim().toLowerCase()!=="status" &&
        <button onClick={onOpenDamageCalc} disabled={!onOpenDamageCalc}>Open Damage Calc</button>}</div>
      {childrenRight}
    </div>
  </ConsoleDialog>;
}

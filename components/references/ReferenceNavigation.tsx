"use client";

import {createContext, useContext, type ReactNode} from "react";

export type ReferenceKind = "move" | "ability" | "species" | "status";
export type ReferenceTarget = {kind: ReferenceKind; name: string; source?: string};
export const ReferenceNavigation = createContext<((target: ReferenceTarget | "library") => void) | null>(null);

export function ReferenceButton({kind,name,children,className}: ReferenceTarget & {children?:ReactNode;className?:string}) {
  const open = useContext(ReferenceNavigation);
  if (!open) return <span>{children ?? name}</span>;
  return <button type="button" className={className ?? "reference-link"} onClick={()=>open({kind,name})}>{children ?? name}</button>;
}

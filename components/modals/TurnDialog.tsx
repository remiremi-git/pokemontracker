import type { ReactNode } from "react";
import { ConsoleDialog, DialogHeading } from "./ConsoleDialog";

export default function TurnDialog({title, onClose, children}: {title: string; onClose: () => void; children: ReactNode}) {
  return <ConsoleDialog title={title} kind="combat" onClose={onClose}><DialogHeading>{title}</DialogHeading>{children}</ConsoleDialog>;
}

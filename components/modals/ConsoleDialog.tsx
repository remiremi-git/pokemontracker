import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Activity, BookOpen, Crosshair, FolderOpen, History, Settings2, ShieldAlert, Swords, UserRound, UsersRound } from "lucide-react";

const icons = { combat: Swords, status: Activity, damage: Crosshair, campaign: FolderOpen, reference: BookOpen, history: History, settings: Settings2, confirm: ShieldAlert, trainer: UsersRound, participant: UserRound };
type Kind = keyof typeof icons;
const PortalHost = createContext<HTMLElement | null>(null);
const DialogKind = createContext<Kind>("combat");
export const useDialogPortalHost = () => useContext(PortalHost);

export function DialogHeading({children}: {children: ReactNode}) {
  const Icon = icons[useContext(DialogKind)];
  return <h2 className="console-dialog-heading"><Icon size={19} aria-hidden/>{children}</h2>;
}

export function ConsoleDialog({title, kind, size = "small", children, onClose}: {
  title: string; kind: Kind; size?: "small" | "medium" | "large"; children: ReactNode; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    setHost(dialog);
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    };
  }, []);
  return <dialog ref={ref} className="console-dialog" data-size={size} data-kind={kind} aria-label={title}
    onCancel={e => {e.preventDefault(); e.stopPropagation(); onClose();}}>
    <PortalHost.Provider value={host}><DialogKind.Provider value={kind}>{children}</DialogKind.Provider></PortalHost.Provider>
  </dialog>;
}

export function ConfirmAction({title, message, action, onCancel, onConfirm}: {
  title: string; message: string; action: string; onCancel: () => void; onConfirm: () => void;
}) {
  return <ConsoleDialog kind="confirm" title={title} onClose={onCancel}>
    <DialogHeading>{title}</DialogHeading><p>{message}</p>
    <div className="dialog-actions"><button autoFocus onClick={onCancel}>Cancel</button><button className="destructive" onClick={onConfirm}>{action}</button></div>
  </ConsoleDialog>;
}

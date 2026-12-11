import { useEffect, useSyncExternalStore } from "react";
import { moveCatalog } from "./catalogClient";

const refreshMoves = () => moveCatalog.load(true);

export function useAllMoves() {
  const snapshot = useSyncExternalStore(moveCatalog.subscribe, moveCatalog.getSnapshot, moveCatalog.getServerSnapshot);
  useEffect(() => { void moveCatalog.load(); }, []);
  return { ...snapshot, moves: snapshot.items, refreshMoves };
}

import { useEffect, useSyncExternalStore } from "react";
import { abilityCatalog } from "./catalogClient";

export function useAllAbilities() {
  const snapshot = useSyncExternalStore(
    abilityCatalog.subscribe, abilityCatalog.getSnapshot, abilityCatalog.getServerSnapshot,
  );
  useEffect(() => { void abilityCatalog.load(); }, []);
  return { ...snapshot, abilities: snapshot.items };
}

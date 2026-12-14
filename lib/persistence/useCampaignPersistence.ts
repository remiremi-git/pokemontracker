import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createLocalStorageCampaignStore } from "./localstorage";
import type { CampaignId, CampaignMeta } from "./types";

type Options<TState> = {
  initialState: TState;
  state: TState;
  restoreState: (state: TState) => TState;
  setState: (state: TState) => void;
};

export function useCampaignPersistence<TState>({
  initialState,
  state,
  restoreState,
  setState,
}: Options<TState>) {
  const store = useMemo(() => createLocalStorageCampaignStore<TState>(), []);
  const [campaigns, setCampaigns] = useState<CampaignMeta[]>([]);
  const [activeId, setActiveId] = useState<CampaignId | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const current = useRef<{ id: CampaignId | null; state: TState }>({ id: null, state: initialState });
  const lastSaved = useRef<{ id: CampaignId; state: TState } | null>(null);

  const refreshList = useCallback(() => {
    setCampaigns(store.list());
  }, [store]);

  function showCampaign(id: CampaignId | null, select = true) {
    const next = id ? restoreState(store.load(id)) : initialState;
    if (select) store.setActiveId(id);
    current.current = { id, state: next };
    lastSaved.current = id ? { id, state: next } : null;
    setState(next);
    setActiveId(id);
    setSaveError(null);
  }

  function runAction<T>(action: () => T, fallback: string): T | undefined {
    setActionError(null);
    try {
      return action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : fallback);
    }
  }

  useEffect(() => {
    runAction(() => {
      refreshList();
      showCampaign(store.getActiveId(), false);
    }, "Failed to load campaigns");
    setIsHydrating(false);
    // Read the saved campaign once. Later changes to catalog data must not reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveCurrentCampaign = useCallback(() => {
    const { id, state: currentState } = current.current;
    if (!id || (lastSaved.current?.id === id && lastSaved.current.state === currentState)) {
      return true;
    }

    try {
      store.save(id, currentState);
      refreshList();
      lastSaved.current = { id, state: currentState };
      setSaveError(null);
      return true;
    } catch (error) {
      setSaveError(error instanceof Error && error.message.startsWith("Another tab") ? error.message : "Could not save the latest changes. Retry or export the campaign from Campaigns.");
      return false;
    }
  }, [refreshList, store]);

  // Persist committed edits before the browser can paint or handle the next interaction.
  useLayoutEffect(() => {
    if (isHydrating) return;
    current.current = { id: activeId, state };
    saveCurrentCampaign();
  }, [activeId, isHydrating, saveCurrentCampaign, state]);

  useEffect(() => {
    if (!saveError) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [saveError]);

  async function createCampaign(name: string) {
    if (!saveCurrentCampaign()) return;
    runAction(() => {
      showCampaign(store.create(name, current.current.id ? initialState : current.current.state));
      refreshList();
    }, "Failed to create campaign");
  }

  async function loadCampaign(id: CampaignId) {
    if (!saveCurrentCampaign()) return false;
    return runAction(() => {
      showCampaign(id);
      return true;
    }, "Failed to load campaign") ?? false;
  }

  async function renameCampaign(id: CampaignId, name: string) {
    return runAction(() => {
      store.rename(id, name);
      refreshList();
      return true;
    }, "Failed to rename campaign") ?? false;
  }

  async function deleteCampaign(id: CampaignId) {
    runAction(() => {
      store.remove(id);
      refreshList();
      if (id === current.current.id) {
        showCampaign(null, false);
        showCampaign(store.getActiveId(), false);
      }
    }, "Failed to delete campaign");
  }

  async function duplicateCampaign(id: CampaignId) {
    if (!saveCurrentCampaign()) return;
    runAction(() => {
      showCampaign(store.duplicate(id, ""));
      refreshList();
    }, "Failed to duplicate campaign");
  }

  async function exportCampaign(id: CampaignId) {
    return runAction(() => {
      const meta = campaigns.find((campaign) => campaign.id === id);
      const { id: currentId, state: currentState } = current.current;
      if (id === currentId && lastSaved.current?.state !== currentState && meta) {
        return JSON.stringify({ meta, state: currentState });
      }
      return store.exportCampaign(id);
    }, "Failed to export campaign");
  }

  async function importCampaign(json: string) {
    if (!saveCurrentCampaign()) return;
    runAction(() => {
      showCampaign(store.importCampaign(json), false);
      refreshList();
    }, "Failed to import campaign");
  }

  const readSavedState = useCallback((id: CampaignId) => {
    try { return createLocalStorageCampaignStore<TState>().load(id); } catch { return null; }
  }, [store]);

  return {
    campaigns,
    readSavedState,
    activeId,
    getActiveCampaignId: () => current.current.id,
    isHydrating,
    error: actionError ?? saveError,
    saveError,
    saveCurrentCampaign,
    createCampaign,
    loadCampaign,
    renameCampaign,
    deleteCampaign,
    duplicateCampaign,
    exportCampaign,
    importCampaign,
  };
}

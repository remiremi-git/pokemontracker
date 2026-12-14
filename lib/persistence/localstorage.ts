// lib/persistence/localstorage.ts
import type { CampaignId, CampaignMeta, CampaignRecord } from "./types";

const STORAGE_PREFIX = "pokemon-tracker";
const INDEX_KEY = `${STORAGE_PREFIX}:campaignIndex:v1`;
const ACTIVE_KEY = `${STORAGE_PREFIX}:activeCampaignId:v1`;
const CAMPAIGN_KEY = (id: CampaignId) => `${STORAGE_PREFIX}:campaign:${id}:v1`;

const VERSION = 1;

function isBrowser() {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

function now() {
  return Date.now();
}

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCampaignRecord<TState>(raw: string | null): CampaignRecord<TState> | null {
  const record = safeParse<CampaignRecord<TState>>(raw);
  if (!record || typeof record.meta?.name !== "string" || !isObject(record.state)) {
    return null;
  }

  // Older saves may omit collections that the tracker can default on load.
  for (const key of ["combatants", "noncombatants", "trainers", "historyEntries"]) {
    const entries = record.state[key];
    if (entries != null && (!Array.isArray(entries) || !entries.every(isObject))) {
      return null;
    }
  }
  return record;
}

function readIndex(): CampaignMeta[] {
  if (!isBrowser()) return [];
  const parsed = safeParse<CampaignMeta[]>(localStorage.getItem(INDEX_KEY));
  return Array.isArray(parsed) ? parsed : [];
}

function writeIndex(index: CampaignMeta[]) {
  if (!isBrowser()) return;
  localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

function indexWith(meta: CampaignMeta) {
  const index = readIndex();
  const i = index.findIndex((m) => m.id === meta.id);
  const next = [...index];
  if (i >= 0) next[i] = meta;
  else next.push(meta);
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  return next;
}

function writeRecord<TState>(record: CampaignRecord<TState>, activate = false) {
  const recordKey = CAMPAIGN_KEY(record.meta.id);
  const oldRecord = localStorage.getItem(recordKey);
  const oldIndex = localStorage.getItem(INDEX_KEY);
  const nextIndex = JSON.stringify(indexWith(record.meta));
  localStorage.setItem(recordKey, JSON.stringify(record));
  try {
    localStorage.setItem(INDEX_KEY, nextIndex);
    if (activate) {
      try {
        localStorage.setItem(ACTIVE_KEY, record.meta.id);
      } catch (error) {
        if (oldIndex === null) localStorage.removeItem(INDEX_KEY);
        else localStorage.setItem(INDEX_KEY, oldIndex);
        throw error;
      }
    }
  } catch (error) {
    if (oldRecord === null) localStorage.removeItem(recordKey);
    else localStorage.setItem(recordKey, oldRecord);
    throw error;
  }
}

function removeMeta(id: CampaignId) {
  const index = readIndex().filter((m) => m.id !== id);
  writeIndex(index);
}

function genId(): CampaignId {
  return `c_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

export interface CampaignStore<TState> {
  list(): CampaignMeta[];
  getActiveId(): CampaignId | null;
  setActiveId(id: CampaignId | null): void;

  create(name: string, initialState: TState): CampaignId;
  load(id: CampaignId): TState;
  save(id: CampaignId, state: TState): void;

  rename(id: CampaignId, name: string): void;
  remove(id: CampaignId): void;
  duplicate(id: CampaignId, newName: string): CampaignId;

  exportCampaign(id: CampaignId): string;
  importCampaign(json: string): CampaignId;
}

export function createLocalStorageCampaignStore<TState>(): CampaignStore<TState> {
  const loaded = new Map<CampaignId, string>();
  return {
    list() {
      return readIndex();
    },

    getActiveId() {
      if (!isBrowser()) return null;
      return localStorage.getItem(ACTIVE_KEY);
    },

    setActiveId(id) {
      if (!isBrowser()) return;
      if (id) localStorage.setItem(ACTIVE_KEY, id);
      else localStorage.removeItem(ACTIVE_KEY);
    },

    create(name, initialState) {
      if (!isBrowser()) throw new Error("localStorage unavailable (not in browser)");
      const id = genId();
      const meta: CampaignMeta = {
        id,
        name: name.trim() || "Untitled Campaign",
        createdAt: now(),
        updatedAt: now(),
        version: VERSION,
      };

      const record: CampaignRecord<TState> = { meta, state: initialState };
      writeRecord(record, !this.getActiveId());

      return id;
    },

    load(id) {
      if (!isBrowser()) throw new Error("localStorage unavailable (not in browser)");
      const raw = localStorage.getItem(CAMPAIGN_KEY(id));
      if (!raw) throw new Error(`Campaign not found: ${id}`);
      const record = readCampaignRecord<TState>(raw);
      if (!record) throw new Error("Campaign data could not be read. Export it from Campaigns to keep a copy.");
      loaded.set(id, raw);
      return record.state;
    },

    save(id, state) {
      if (!isBrowser()) return;

      const raw = localStorage.getItem(CAMPAIGN_KEY(id));
      const baseline = loaded.get(id);
      const existing = safeParse<CampaignRecord<TState>>(raw);
      if (baseline && baseline !== raw && JSON.stringify(safeParse<CampaignRecord<TState>>(baseline)?.state) !== JSON.stringify(existing?.state)) {
        throw new Error("Another tab saved this campaign. Export your edits, then reload.");
      }
      if (!existing) throw new Error(`Campaign not found: ${id}`);

      const meta: CampaignMeta = {
        ...existing.meta,
        updatedAt: now(),
        version: VERSION,
      };

      const record: CampaignRecord<TState> = { meta, state };
      writeRecord(record);
      loaded.set(id, JSON.stringify(record));
    },

    rename(id, name) {
      if (!isBrowser()) return;

      const existing = safeParse<CampaignRecord<TState>>(localStorage.getItem(CAMPAIGN_KEY(id)));
      if (!existing) throw new Error(`Campaign not found: ${id}`);

      const meta: CampaignMeta = {
        ...existing.meta,
        name: name.trim() || existing.meta.name,
        updatedAt: now(),
      };

      const record: CampaignRecord<TState> = { meta, state: existing.state };
      writeRecord(record);
    },

    remove(id) {
      if (!isBrowser()) return;

      localStorage.removeItem(CAMPAIGN_KEY(id));
      removeMeta(id);

      const active = this.getActiveId();
      if (active === id) {
        const remaining = readIndex();
        const nextActive = remaining[0]?.id ?? null;
        this.setActiveId(nextActive);
      }
    },

    duplicate(id, newName) {
      const state = this.load(id);
      const metas = this.list();
      const src = metas.find((m) => m.id === id);

      const name =
        (newName && newName.trim()) ||
        (src ? `${src.name} (Copy)` : "Untitled Campaign (Copy)");

      return this.create(name, state);
    },

    exportCampaign(id) {
      if (!isBrowser()) throw new Error("localStorage unavailable (not in browser)");
      const raw = localStorage.getItem(CAMPAIGN_KEY(id));
      if (!raw) throw new Error(`Campaign not found: ${id}`);
      return raw;
    },

    importCampaign(json) {
      if (!isBrowser()) throw new Error("localStorage unavailable (not in browser)");
      const parsed = readCampaignRecord<TState>(json);
      if (!parsed) throw new Error("Invalid campaign JSON");

      const newId = genId();
      const meta: CampaignMeta = {
        id: newId,
        name: parsed.meta.name.trim() || "Imported Campaign",
        createdAt: now(),
        updatedAt: now(),
        version: VERSION,
      };

      const record: CampaignRecord<TState> = { meta, state: parsed.state };
      writeRecord(record, true);

      return newId;
    },
  };
}

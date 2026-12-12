import { fetchNotionJson, NotionRequestError, queryAllDatabasePages, type Connection, type FetchLike, type QueryProgress } from "./notion-client";
import { relationTitles } from "./relation-titles";
import { titleToPlainText } from "./rich-text";
import type { NotionPage, NotionProperty } from "./notion-types";
import { normalizeNotionId } from "./normalize";

type RosterProperty = NotionProperty & {
  id?: string;
  has_more?: boolean;
  relation?: Array<{ id: string }>;
  formula?: { number?: number | null };
  rollup?: { number?: number | null; array?: RosterProperty[] };
};

function readNumber(property?: RosterProperty): number | null {
  return property?.number ?? property?.formula?.number ?? property?.rollup?.number ??
    property?.rollup?.array?.map(readNumber).find((value) => value !== null) ?? null;
}


const fields = ["Species", "Ability", "Nature", "Moves Known"] as const;
type ReferenceField = typeof fields[number];
type Relation = { id: string };
type PropertyProgress = { ids: Relation[]; cursors: Set<string>; cursor?: string };
const newQuery = (): QueryProgress => ({ pages: [], cursors: new Set() });

function checkpoint() {
  return { metrics: { requests: 0, retries: 0, rateLimits: {} as Record<string, number>, cacheHits: 0, titleReads: 0, resumed: false },
    query: newQuery(), catalogs: new Map<string, QueryProgress>(),
    properties: new Map<string, PropertyProgress>(), resolved: new Map<string, string>() };
}
type Progress = ReturnType<typeof checkpoint>;

async function completeRelations(page: NotionPage, config: Connection, progress: Progress, fetchImpl?: FetchLike) {
  for (const field of ["Trainer", ...fields]) {
    const prop = page.properties[field] as RosterProperty | undefined;
    if (field === "Moves Known" && !Array.isArray(prop?.relation)) {
      throw new Error("Missing Moves Known relation on roster row");
    }
    if (!prop?.has_more) continue;
    if (!prop.id) throw new Error("Missing paginated relation property ID");
    const path = "pages/" + page.id + "/properties/" + encodeURIComponent(decodeURIComponent(prop.id));
    const state = progress.properties.get(path) ?? { ids: [], cursors: new Set<string>() } as PropertyProgress;
    progress.properties.set(path, state);
    while (true) {
      const url = path + (state.cursor ? "?start_cursor=" + encodeURIComponent(state.cursor) : "");
      const data = await fetchNotionJson<{ results: { relation?: Relation }[]; has_more: boolean; next_cursor?: string }>(url, config, undefined, fetchImpl);
      if (!Array.isArray(data.results) || data.results.some(item => !item.relation?.id)) throw new Error("Invalid relation property");
      if (data.has_more && (!data.next_cursor || state.cursors.has(data.next_cursor))) throw new Error("Invalid relation cursor");
      state.ids.push(...data.results.map(item => item.relation!));
      if (!data.has_more) break;
      state.cursor = data.next_cursor!;
      state.cursors.add(state.cursor);
    }
    page.properties[field] = { ...prop, relation: state.ids, has_more: false } as RosterProperty;
    progress.properties.delete(path);
  }
}

function rosterRecord(page: NotionPage, requested: string[], titles: Map<string, string>) {
  const props: Record<string, RosterProperty | undefined> = page.properties;
  const trainerRelations = new Set(props.Trainer?.relation?.map(({ id }) => normalizeNotionId(id)));
  const trainerNotionId = requested.find((id) => trainerRelations.has(id));
  if (!trainerNotionId || !page.id) throw new Error("Invalid Notion trainer relation");

  const titlesFor = (field: string) => (props[field]?.relation ?? []).map(({ id }) => titles.get(normalizeNotionId(id))!);
  return {
    notionId: page.id,
    trainerNotionId,
    name: titleToPlainText(props.Name?.title) || null,
    level: props.Level?.number ?? null,
    speciesName: titlesFor("Species")[0] ?? null,
    ability: titlesFor("Ability")[0] ?? null,
    moves: titlesFor("Moves Known"),
    nature: titlesFor("Nature")[0] ?? null,
    baseStats: {
      baseHP: readNumber(props["Base HP"]),
      baseAttack: readNumber(props["Base Attack"]),
      baseDefense: readNumber(props["Base Defense"]),
      baseSpAttack: readNumber(props["Base Special Attack"]),
      baseSpDefense: readNumber(props["Base Special Defense"]),
      baseSpeed: readNumber(props["Base Speed"]),
    },
  };
}


export type RosterRecord = ReturnType<typeof rosterRecord>;
type Settings = { movesDatabaseId?: string; abilitiesDatabaseId?: string };
type SyncResult = Awaited<ReturnType<typeof readRoster>>;

async function readRoster(token: string, databaseId: string, requested: string[], progress: Progress,
  options: Settings, resumed: boolean, fetchImpl?: FetchLike) {
  const metrics = progress.metrics;
  metrics.resumed = resumed;
  const config = { notionToken: token, metrics };
  const cache = relationTitles(token, fetchImpl);
  const pages = await queryAllDatabasePages(databaseId, config, fetchImpl, {
    or: requested.map(id => ({ property: "Trainer", relation: { contains: id } })),
  }, progress.query);
  const unique = [...new Map(pages.map(page => [page.id, page])).values()];
  const pending = new Map<string, ReferenceField>();
  for (const page of unique) {
    if (!page.id || !page.properties) throw new Error("Invalid Notion roster row");
    await completeRelations(page, config, progress, fetchImpl);
    for (const field of fields) {
      for (const { id } of (page.properties[field] as RosterProperty)?.relation ?? []) {
        if (!id) throw new Error("Invalid roster relation ID");
        const key = normalizeNotionId(id);
        if (progress.resolved.has(key) || pending.has(key)) continue;
        const known = cache.get(key);
        if (known) { progress.resolved.set(key, known); metrics.cacheHits++; }
        else pending.set(key, field);
      }
    }
  }

  // For large sets a paginated catalog read costs fewer requests than one per assignment.
  for (const [field, db, threshold] of [
    ["Moves Known", options.movesDatabaseId, 8], ["Ability", options.abilitiesDatabaseId, 4],
  ] as const) {
    if (!db || [...pending.values()].filter(value => value === field).length < threshold) continue;
    const query = progress.catalogs.get(db) ?? newQuery();
    progress.catalogs.set(db, query);
    for (const page of await queryAllDatabasePages(db, config, fetchImpl, undefined, query)) {
      const title = titleToPlainText(page.properties?.Name?.title);
      if (!page.id || !title) continue;
      cache.put(page.id, title);
      const id = normalizeNotionId(page.id);
      if (pending.delete(id)) progress.resolved.set(id, title);
    }
  }
  for (const id of pending.keys()) {
    const page = await fetchNotionJson<NotionPage>("pages/" + id, config, undefined, fetchImpl);
    const title = Object.values(page.properties ?? {}).map(prop => titleToPlainText(prop?.title)).find(Boolean);
    if (!title) throw new Error("Missing Notion relation title");
    metrics.titleReads++;
    cache.put(id, title);
    progress.resolved.set(id, title);
  }
  return { pokemon: unique.map(page => rosterRecord(page, requested, progress.resolved)), metrics };
}

export function createRosterSync(token: string, databaseId: string, options: Settings = {}, fetchImpl?: FetchLike) {
  const interrupted = new Map<string, { progress: Progress; expires: number }>();
  const running = new Map<string, Promise<SyncResult>>();
  return function sync(trainerIds: string[]): Promise<SyncResult> {
    const requested = [...new Set(trainerIds.map(normalizeNotionId).filter(Boolean))];
    if (!requested.length) return Promise.resolve({ pokemon: [], metrics: {
      requests: 0, retries: 0, rateLimits: {}, cacheHits: 0, titleReads: 0, resumed: false,
    } });
    const key = JSON.stringify(requested);
    const existing = running.get(key);
    if (existing) return existing;
    for (const [id, entry] of interrupted) if (entry.expires <= Date.now()) interrupted.delete(id);
    const saved = interrupted.get(key);
    interrupted.delete(key);
    const progress = saved?.progress ?? checkpoint();
    const promise = readRoster(token, databaseId, requested, progress, options, !!saved, fetchImpl)
      .catch(error => {
        if (error instanceof NotionRequestError && error.retryable) {
          if (interrupted.size >= 32) interrupted.delete(interrupted.keys().next().value!);
          interrupted.set(key, { progress, expires: Date.now() + 10 * 60_000 });
        }
        throw error;
      }).finally(() => running.delete(key));
    running.set(key, promise);
    return promise;
  };
}

export async function fetchRoster(token: string, databaseId: string, trainerIds: string[], fetchImpl?: FetchLike) {
  return (await createRosterSync(token, databaseId, {}, fetchImpl)(trainerIds)).pokemon;
}

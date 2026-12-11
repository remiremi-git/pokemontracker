import { fetchNotionJson, queryAllDatabasePages, type FetchLike } from "./notion-client";
import { titleToPlainText } from "./rich-text";
import type { NotionPage, NotionProperty } from "./notion-types";

import { normalizeNotionId } from "./normalize";

type RosterProperty = NotionProperty & {
  relation?: Array<{ id: string }>;
  formula?: { number?: number | null };
  rollup?: { number?: number | null; array?: RosterProperty[] };
};

function readNumber(property?: RosterProperty): number | null {
  return property?.number ?? property?.formula?.number ?? property?.rollup?.number ??
    property?.rollup?.array?.map(readNumber).find((value) => value !== null) ?? null;
}

const referenceFields = ["Species", "Ability", "Nature", "Moves Known"];

export async function fetchRoster(
  token: string,
  databaseId: string,
  trainerIds: string[],
  fetchImpl: FetchLike = fetch,
) {
  const requested = [...new Set(trainerIds.map(normalizeNotionId).filter(Boolean))];
  if (!requested.length) return [];
  const config = { notionToken: token };
  const pages = await queryAllDatabasePages(databaseId, config, fetchImpl, {
    or: requested.map((id) => ({ property: "Trainer", relation: { contains: id } })),
  });

  const ids = new Set<string>();
  for (const page of pages) {
    if (!page.id || !page.properties) throw new Error("Invalid Notion roster row");
    for (const field of referenceFields) {
      const property: RosterProperty | undefined = page.properties[field];
      for (const relation of property?.relation ?? []) ids.add(relation.id);
    }
  }
  const relationIds = [...ids];
  const titles = new Map<string, string>();
  for (let i = 0; i < relationIds.length; i += 4) {
    await Promise.all(relationIds.slice(i, i + 4).map(async (id) => {
      const page = await fetchNotionJson<NotionPage>("pages/" + id, config, undefined, fetchImpl);
      const title = Object.values(page.properties ?? {}).map((prop) => titleToPlainText(prop?.title)).find(Boolean);
      if (!title) throw new Error("Missing Notion relation title");
      titles.set(id, title);
    }));
  }

  return [...new Map(pages.map((page) => [page.id, page])).values()].map((page) => {
    const props: Record<string, RosterProperty | undefined> = page.properties;
    const trainerRelations = new Set(props.Trainer?.relation?.map(({ id }) => normalizeNotionId(id)));
    const trainerNotionId = requested.find((id) => trainerRelations.has(id));
    if (!trainerNotionId || !page.id) throw new Error("Invalid Notion trainer relation");

    const titlesFor = (field: string) => (props[field]?.relation ?? []).map(({ id }) => titles.get(id) ?? "");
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
  });
}

export type RosterRecord = Awaited<ReturnType<typeof fetchRoster>>[number];

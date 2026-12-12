import { relationTitles } from "./relation-titles";
import { queryAllDatabasePages, type FetchLike, type NotionSyncConfig } from "./notion-client";
import type { TrackerAbility, TrackerMove } from "./transform";
import { transformAbilityPage, transformMovePage } from "./transform";

export async function fetchAllMovesFromNotion(
  config: Pick<NotionSyncConfig, "notionToken" | "movesDatabaseId" | "notionVersion">,
  fetchImpl?: FetchLike
): Promise<TrackerMove[]> {
  const pages = await queryAllDatabasePages(config.movesDatabaseId, config, fetchImpl);
  const moves = pages.map(transformMovePage).filter(item => item.name);
  const titles = relationTitles(config.notionToken, fetchImpl);
  for (const item of moves) titles.put(item.id, item.name);
  return moves;
}

export async function fetchAllAbilitiesFromNotion(
  config: Pick<NotionSyncConfig, "notionToken" | "abilitiesDatabaseId" | "notionVersion">,
  fetchImpl?: FetchLike
): Promise<TrackerAbility[]> {
  const pages = await queryAllDatabasePages(config.abilitiesDatabaseId, config, fetchImpl);
  const abilities = pages.map(transformAbilityPage).filter(item => item.name);
  const titles = relationTitles(config.notionToken, fetchImpl);
  for (const item of abilities) titles.put(item.id, item.name);
  return abilities;
}

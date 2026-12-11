import type { NotionPage, NotionQueryResponse } from "./notion-types";

export type NotionSyncConfig = {
  notionToken: string;
  movesDatabaseId: string;
  abilitiesDatabaseId: string;
  notionVersion?: string;
};

export type FetchLike = typeof fetch;
type Connection = Pick<NotionSyncConfig, "notionToken" | "notionVersion">;

export class NotionRequestError extends Error {
  constructor(readonly status: number) {
    super("Notion returned HTTP " + status);
  }
}

export async function fetchNotionJson<T>(
  endpoint: string,
  config: Connection,
  body?: object,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  if (!config.notionToken) throw new Error("Missing Notion token");
  const response = await fetchImpl("https://api.notion.com/v1/" + endpoint, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + config.notionToken,
      "Notion-Version": config.notionVersion ?? "2022-06-28",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new NotionRequestError(response.status);
  return response.json();
}

export async function queryAllDatabasePages(
  databaseId: string,
  config: Connection,
  fetchImpl: FetchLike = fetch,
  filter?: object,
): Promise<NotionPage[]> {
  if (!databaseId) throw new Error("Missing Notion database ID");
  const results: NotionPage[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const data = await fetchNotionJson<NotionQueryResponse>(
      "databases/" + databaseId + "/query", config, { filter, start_cursor: cursor }, fetchImpl,
    );
    if (!Array.isArray(data.results)) throw new Error("Invalid Notion page results");
    results.push(...data.results);
    if (!data.has_more) return results;
    cursor = data.next_cursor ?? undefined;
    if (!cursor || seenCursors.has(cursor)) throw new Error("Invalid Notion pagination cursor");
    seenCursors.add(cursor);
  } while (cursor);
  return results;
}

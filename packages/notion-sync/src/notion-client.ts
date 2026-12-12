import type { NotionPage, NotionQueryResponse } from "./notion-types";

export type NotionSyncConfig = {
  notionToken: string;
  movesDatabaseId: string;
  abilitiesDatabaseId: string;
  notionVersion?: string;
};
export type FetchLike = typeof fetch;
export type RequestMetrics = {
  requests: number;
  retries: number;
  rateLimits: Record<string, number>;
};
export type Connection = Pick<NotionSyncConfig, "notionToken" | "notionVersion"> & { metrics?: RequestMetrics };

export class NotionRequestError extends Error {
  constructor(readonly status: number, readonly retryAfter = 0, readonly reason = "") {
    super("Notion returned HTTP " + status);
  }
  get retryable() {
    return (this.status === 429 || this.status === 529) && this.reason !== "public_api_request_blocked";
  }
}

type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };
const systemClock: Clock = { now: Date.now, sleep: ms => new Promise(resolve => setTimeout(resolve, ms)) };

// One queue per integration in a running server. Serializing the response as well as the
// start lets a throttle response pause the next caller before it sends another request.
export function createNotionRequester(fetchImpl: FetchLike, clock = systemClock) {
  let tail = Promise.resolve();
  let nextStart = 0;
  let cooldown: { until: number; error: NotionRequestError } | undefined;
  function attempt(endpoint: string, config: Connection, body: object | undefined, retry: number) {
    const pending = tail.then(async () => {
      const remaining = (cooldown?.until ?? 0) - clock.now();
      if (cooldown && remaining > 6000) {
        throw new NotionRequestError(cooldown.error.status, Math.ceil(remaining / 1000), cooldown.error.reason);
      }
      const delay = Math.max(nextStart, cooldown?.until ?? 0) - clock.now();
      if (delay > 0) await clock.sleep(delay);
      nextStart = clock.now() + 360;
      if (config.metrics) config.metrics.requests++;
      const response = await fetchImpl("https://api.notion.com/v1/" + endpoint, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + config.notionToken,
          "Notion-Version": config.notionVersion ?? "2022-06-28", "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (response.ok) return response;
      if (response.status !== 429 && response.status !== 529) throw new NotionRequestError(response.status);
      const data = await response.json().catch(() => null);
      const reason = data?.additional_data?.rate_limit_reason ?? data?.code ?? String(response.status);
      const header = Number(response.headers.get("retry-after") ?? data?.additional_data?.retry_after ?? 0);
      const seconds = Math.max(Number.isFinite(header) ? header : 0, 2 ** retry);
      const error = new NotionRequestError(response.status, seconds, reason);
      if (config.metrics) config.metrics.rateLimits[reason] = (config.metrics.rateLimits[reason] ?? 0) + 1;
      if (error.retryable) cooldown = { until: clock.now() + seconds * 1000, error };
      throw error;
    });
    tail = pending.then(() => {}, () => {});
    return pending;
  }
  return async function request<T>(endpoint: string, config: Connection, body?: object): Promise<T> {
    for (let retry = 0; ; retry++) {
      try {
        const response = await attempt(endpoint, config, body, retry);
        return await response.json() as T;
      } catch (err) {
        if (!(err instanceof NotionRequestError) || !err.retryable || err.retryAfter > 6 || retry >= 2) throw err;
        if (config.metrics) config.metrics.retries++;
      }
    }
  };
}

type Requester = ReturnType<typeof createNotionRequester>;
const host = globalThis as typeof globalThis & { trackerNotionFetch?: FetchLike; trackerNotionQueues?: WeakMap<FetchLike, Map<string, Requester>> };
const defaultFetch = host.trackerNotionFetch ??= (input, init) => fetch(input, init);
const queues = host.trackerNotionQueues ??= new WeakMap();

export function fetchNotionJson<T>(endpoint: string, config: Connection, body?: object, fetchImpl = defaultFetch): Promise<T> {
  if (!config.notionToken) throw new Error("Missing Notion token");
  let pool = queues.get(fetchImpl);
  if (!pool) queues.set(fetchImpl, pool = new Map());
  let request = pool.get(config.notionToken);
  if (!request) pool.set(config.notionToken, request = createNotionRequester(fetchImpl));
  return request<T>(endpoint, config, body);
}

export type QueryProgress = { pages: NotionPage[]; cursors: Set<string>; cursor?: string; complete?: boolean };
export async function queryAllDatabasePages(
  databaseId: string, config: Connection, fetchImpl?: FetchLike, filter?: object,
  progress: QueryProgress = { pages: [], cursors: new Set() },
): Promise<NotionPage[]> {
  if (!databaseId) throw new Error("Missing Notion database ID");
  while (!progress.complete) {
    const data = await fetchNotionJson<NotionQueryResponse>("databases/" + databaseId + "/query", config,
      { filter, start_cursor: progress.cursor }, fetchImpl);
    if (!Array.isArray(data.results)) throw new Error("Invalid Notion page results");
    const cursor = data.next_cursor ?? undefined;
    if (data.has_more && (!cursor || progress.cursors.has(cursor))) throw new Error("Invalid Notion pagination cursor");
    progress.pages.push(...data.results);
    progress.complete = !data.has_more;
    progress.cursor = cursor;
    if (cursor) progress.cursors.add(cursor);
  }
  return progress.pages;
}

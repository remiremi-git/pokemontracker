import type { RosterRecord } from "../packages/notion-sync/src/roster";

export async function readRosterSync(trainerNotionIds: string[], isCurrent: () => boolean,
  onWait: (seconds: number) => void,
  request = fetch, sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
): Promise<RosterRecord[]> {
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    if (!isCurrent()) throw new Error("The campaign changed. Sync again in the intended campaign.");
    const response = await request("/api/sync-pokemon", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trainerNotionIds }),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && Array.isArray(data?.pokemon)) return data.pokemon;
    const seconds = Number(response.headers.get("retry-after") ?? data?.retryAfter);
    if (response.status !== 429 || !Number.isFinite(seconds) || seconds <= 0 || attempt >= 2 || waited + seconds > 65) {
      throw new Error(data?.error ?? "The sync failed. Your roster was kept.");
    }
    waited += seconds;
    onWait(seconds);
    await sleep(seconds * 1000);
  }
}

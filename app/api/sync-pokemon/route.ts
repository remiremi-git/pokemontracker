import { NextResponse } from "next/server";
import { NotionRequestError } from "../../../packages/notion-sync/src/notion-client";
import { createRosterSync } from "../../../packages/notion-sync/src/roster";

const sync = createRosterSync(process.env.NOTION_API_KEY ?? "",
  process.env.NOTION_ROSTER_DB_ID ?? "1d9e9a6e585480d49e23ccd0d715b829", {
    movesDatabaseId: process.env.NOTION_MOVES_DB_ID,
    abilitiesDatabaseId: process.env.NOTION_ABILITIES_DB_ID,
  });

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const trainerIds = Array.isArray(body?.trainerNotionIds)
    ? body.trainerNotionIds.filter((id: unknown): id is string => typeof id === "string" && !!id.trim())
    : [];
  try {
    const result = await sync(trainerIds);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof NotionRequestError && error.retryable) {
      const seconds = Math.max(1, Math.ceil(error.retryAfter));
      return NextResponse.json({
        error: `Notion paused the sync. Retry in ${seconds}s. Your roster was kept.`,
        retryAfter: seconds, reason: error.reason,
      }, { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "no-store" } });
    }
    return NextResponse.json({
      error: "The roster could not be read completely from Notion. Your roster was kept.",
    }, { status: 502 });
  }
}

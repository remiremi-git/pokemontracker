import { NextResponse } from "next/server";
import { NotionRequestError } from "../../../packages/notion-sync/src/notion-client";
import { fetchRoster } from "../../../packages/notion-sync/src/roster";

const DEFAULT_ROSTER_DATABASE_ID = "1d9e9a6e585480d49e23ccd0d715b829";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const trainerIds = Array.isArray(body?.trainerNotionIds)
    ? body.trainerNotionIds.filter((id: unknown): id is string => typeof id === "string" && !!id.trim())
    : [];
  if (!trainerIds.length) return NextResponse.json({ pokemon: [] });

  try {
    const pokemon = await fetchRoster(
      process.env.NOTION_API_KEY ?? "",
      process.env.NOTION_ROSTER_DB_ID ?? DEFAULT_ROSTER_DATABASE_ID,
      trainerIds,
    );
    return NextResponse.json({ pokemon });
  } catch (error) {
    const rateLimited = error instanceof NotionRequestError && error.status === 429;
    return NextResponse.json({
      error: rateLimited
        ? "Notion rate limited the sync. Wait a moment and try again."
        : "The roster could not be read completely from Notion. Try again.",
    }, { status: rateLimited ? 503 : 502 });
  }
}

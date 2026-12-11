import { NextResponse } from "next/server";
import { fetchAllMovesFromNotion } from "../../../packages/notion-sync/src/fetchers";
import bundled from "../../../public/pokemon-tabletop/moves.json";
import { createCatalogReader } from "../../../lib/catalogReader";

const read = createCatalogReader(
  () => fetchAllMovesFromNotion({
    notionToken: process.env.NOTION_API_KEY ?? "",
    movesDatabaseId: process.env.NOTION_MOVES_DB_ID ?? "",
  }),
  { items: bundled.moves, updatedAt: Date.parse(bundled.updatedAt), version: bundled.version },
);

async function respond(force = false) {
  const { items, ...status } = await read(force);
  return NextResponse.json({
    ...status,
    count: items.length,
    moves: items,
    unavailable: false,
  }, { headers: { "Cache-Control": "no-store" } });
}

export function GET() {
  return respond();
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  return respond(body?.forceRefresh === true);
}

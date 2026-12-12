import { NextResponse } from "next/server";
import { fetchAllAbilitiesFromNotion } from "../../../packages/notion-sync/src/fetchers";
import categories from "../../../data/ability-categories.json";
import bundled from "../../../public/pokemon-tabletop/abilities.json";
import { createCatalogReader } from "../../../lib/catalogReader";

const read = createCatalogReader(
  () => fetchAllAbilitiesFromNotion({
    notionToken: process.env.NOTION_API_KEY ?? "",
    abilitiesDatabaseId: process.env.NOTION_ABILITIES_DB_ID ?? "",
  }),
  { items: bundled.abilities.map(ability => ({ ...ability,
      category: (categories as Record<string,string>)[ability.id] ?? ability.category })), updatedAt: Date.parse(bundled.updatedAt), version: bundled.version },
);

async function respond(force = false) {
  const { items, ...status } = await read(force);
  return NextResponse.json({
    ...status,
    count: items.length,
    abilities: items,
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

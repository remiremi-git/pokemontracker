import { NextResponse } from "next/server";
import { queryAllDatabasePages } from "../../../packages/notion-sync/src/notion-client";
import { createCatalogReader } from "../../../lib/catalogReader";

const NOTION_TOKEN = process.env.NOTION_API_KEY;
const DATABASE_ID = "1d9e9a6e585480a2bc2bc027f69e43c7";

function titleToPlainText(title: any[]): string {
  if (!Array.isArray(title)) return "";
  return title
    .map((t) => t?.plain_text ?? t?.text?.content ?? "")
    .join("")
    .trim();
}

function getTitleFromProperties(props: any): string {
  if (!props || typeof props !== "object") return "";
  for (const key of Object.keys(props)) {
    const prop = props[key];
    if (prop?.type === "title") {
      return titleToPlainText(prop.title);
    }
  }
  return "";
}

function extractStatName(prop: any): string | null {
  if (!prop) return null;
  if (prop.select?.name) return prop.select.name;
  if (prop.rich_text?.length) return titleToPlainText(prop.rich_text);
  if (prop?.type === "title") return titleToPlainText(prop.title);
  return null;
}

async function fetchAllNaturesFromNotion() {
  const results = await queryAllDatabasePages(DATABASE_ID, { notionToken: NOTION_TOKEN ?? "" });
  return results.map((page: any) => {
    const props = page.properties ?? {};
    const name = titleToPlainText(props["Name"]?.title ?? []) || getTitleFromProperties(props);
    const increasedStat = extractStatName(props["Increased stat"]);
    const decreasedStat = extractStatName(props["Decreased stat"]);

    return {
      name,
      increasedStat,
      decreasedStat,
    };
  });
}

const read = createCatalogReader(fetchAllNaturesFromNotion, { items: [], updatedAt: 0 });

export async function GET() {
  const { items, updatedAt, source } = await read();
  return NextResponse.json({
    updatedAt: updatedAt || null,
    count: items.length,
    natures: items,
    unavailable: source === "bundled",
  });
}

import { moveCatalog } from "./catalogClient";

async function fetchMove(name: string) {
  const { items } = await moveCatalog.load();
  return items.find((move) => move.name.toLowerCase() === name.toLowerCase()) ?? null;
}

export function useMoveDetails() {
  return { fetchMove };
}

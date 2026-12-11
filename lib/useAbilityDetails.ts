import { useState } from "react";
import { abilityCatalog } from "./catalogClient";
import type { RuntimeAbility } from "../packages/notion-sync/src/runtime-schema";

export function useAbilityDetails() {
  const [ability, setAbility] = useState<RuntimeAbility | null>(null);
  const [loading, setLoading] = useState(false);

  async function fetchAbility(name: string) {
    if (!name) {
      setAbility(null);
      return null;
    }
    setLoading(true);
    try {
      const { items } = await abilityCatalog.load();
      const found = items.find((item) => item.name.toLowerCase() === name.toLowerCase()) ?? null;
      setAbility(found);
      return found;
    } finally {
      setLoading(false);
    }
  }

  return { ability, loading, fetchAbility };
}

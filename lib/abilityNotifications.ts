import type { RuntimeAbility } from "../packages/notion-sync/src/runtime-schema";

export type AbilityHolder = { uid?: string; name?: string; ability?: string };
export type AbilityNotice = { owner: string; ability: RuntimeAbility; trigger: string };

function key(value: string) {
  return value.trim().toLowerCase().replace(/[\s_\-‐‑–]+/g, " ");
}

export function abilityNotice(catalog: RuntimeAbility[], holder: AbilityHolder | undefined, categories: string[], trigger?: string): AbilityNotice | null {
  if (!holder?.ability) return null;
  const ability = catalog.find(entry => key(entry.name) === key(holder.ability!));
  if (!ability) return null;
  const category = key(ability.category);
  if (!categories.some(value => key(value) === (category === "etb" ? "on enter" : category))) return null;
  return { owner: holder.name ?? "Combatant", ability, trigger: trigger ?? ability.category };
}

import { useAllAbilities } from "@/lib/useAllAbilities";
import { abilityNotice, type AbilityHolder, type AbilityNotice } from "@/lib/abilityNotifications";
import { AbilityReferenceContent } from "./references/ReferenceContent";
import { ReferenceButton } from "./references/ReferenceNavigation";

export function AbilityCard({ notice }: { notice: AbilityNotice }) {
  return <aside className="ability-notice" aria-label={notice.ability.name + " reminder"}>
    <small>{notice.trigger} · {notice.owner}</small><strong><ReferenceButton kind="ability" name={notice.ability.name}/></strong>
    <AbilityReferenceContent ability={notice.ability}/>
  </aside>;
}

export function AbilityAtAction({ holder, categories }: { holder?: AbilityHolder; categories: string[] }) {
  const { abilities } = useAllAbilities();
  const notice = abilityNotice(abilities, holder, categories);
  return notice ? <AbilityCard notice={notice}/> : null;
}

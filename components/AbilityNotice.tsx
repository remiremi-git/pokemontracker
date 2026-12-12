import { useAllAbilities } from "@/lib/useAllAbilities";
import { abilityNotice, type AbilityHolder, type AbilityNotice } from "@/lib/abilityNotifications";
import { renderTextWithLinks } from "./modals/MoveDetailsModal";

export function AbilityCard({ notice }: { notice: AbilityNotice }) {
  return <aside className="ability-notice" aria-label={notice.ability.name + " reminder"}>
    <small>{notice.trigger} · {notice.owner}</small><strong>{notice.ability.name}</strong>
    {renderTextWithLinks(notice.ability.effect)}
  </aside>;
}

export function AbilityAtAction({ holder, categories }: { holder?: AbilityHolder; categories: string[] }) {
  const { abilities } = useAllAbilities();
  const notice = abilityNotice(abilities, holder, categories);
  return notice ? <AbilityCard notice={notice}/> : null;
}

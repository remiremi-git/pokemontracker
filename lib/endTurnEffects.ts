type Status = {name:string;turns?:number};
type Member = {name:string;totalStats:{HP:number;maxHP?:number};types?:string[];status?:Status|null;secondaryStatuses?:Status[]};

export function resolveEndTurn<T extends Member>(combatants:T[], activeIndex:number, weather:{type:string}) {
    const damageLog: { name: string; amount: number; source: string }[] = [];

    const updatedCombatants = combatants.map((c, i) => {
      if (i !== activeIndex) return c;
      const newC = { ...c, totalStats: { ...c.totalStats } };

      const maxHP = c.totalStats?.maxHP ?? 1;

      // ---- Primary status end-of-turn handling (only active mon) ----
      if (i === activeIndex && c.status) {
        let turnsLeft = (c.status.turns ?? 1) - 1;

        if (c.status.name === "Badly Poisoned") {
          turnsLeft = (c.status.turns ?? 0) + 1;
        }

        if (["Burn", "Poison", "Frostbite"].includes(c.status.name)) {
          const dmg = Math.floor(maxHP / 8);
          const currentHP = newC.totalStats?.HP ?? 0;
          newC.totalStats.HP = Math.max(0, currentHP - dmg);
          damageLog.push({ name: c.name, amount: dmg, source: c.status.name });
        }

        if (c.status.name === "Badly Poisoned") {
          const poisonTurns = turnsLeft;
          const dmg = Math.floor((maxHP / 16) * poisonTurns);
          const currentHP = newC.totalStats?.HP ?? 0;
          newC.totalStats.HP = Math.max(0, currentHP - dmg);
          damageLog.push({ name: c.name, amount: dmg, source: "Badly Poisoned" });
        }

        newC.status =
          ["Badly Poisoned"].includes(c.status.name) || turnsLeft > 0
            ? { ...c.status, turns: turnsLeft }
            : null;
      }

      // ---- Secondary statuses end-of-turn handling (only active mon) ----
      if (i === activeIndex && Array.isArray(c.secondaryStatuses)) {
        const newSecondary = c.secondaryStatuses
          .map((s: Status) => {
            const newS = { ...s };

            if (s.name === "Cursed") {
              const dmg = Math.floor(maxHP / 4);
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Cursed" });
            }

            if (typeof s.turns === "number") {
              newS.turns = s.turns - 1;
            }

            return newS;
          })
          .filter((s: Status) => s.turns === undefined || s.turns > 0);

        newC.secondaryStatuses = newSecondary;
      }

      // ✅ NEW: Weather chip damage (only active mon)
      if (i === activeIndex) {
        const w = weather ?? { type: "None", turnsRemaining: 0, isPermanent: false };
        const types: string[] = Array.isArray(c.types) ? c.types : [];

        if (w.type === "Hail") {
          const isIce = types.includes("Ice");
          if (!isIce) {
            const dmg = Math.floor(maxHP / 16);
            if (dmg > 0) {
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Hail" });
            }
          }
        }

        if (w.type === "Sandstorm") {
          const immune = types.includes("Rock") || types.includes("Ground") || types.includes("Steel");
          if (!immune) {
            const dmg = Math.floor(maxHP / 16);
            if (dmg > 0) {
              const currentHP = newC.totalStats?.HP ?? 0;
              newC.totalStats.HP = Math.max(0, currentHP - dmg);
              damageLog.push({ name: c.name, amount: dmg, source: "Sandstorm" });
            }
          }
        }

        // Fog: no effect
        // Rain/Sun: handled in damage calculator only
        // Strong Winds: handled in damage calculator only
      }

      return newC;
    });


  return {updatedCombatants,damageLog};
}

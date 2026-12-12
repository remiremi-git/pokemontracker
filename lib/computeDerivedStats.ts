export default function computeDerivedStats(baseStats: {
  level: number; baseHP: number; baseSpeed: number; baseAttack: number;
  baseDefense: number; baseSpAttack: number; baseSpDefense: number;
}) {
  const {level} = baseStats;
  const hp = Math.floor(baseStats.baseHP / 10 * (level / 5 + 3) ** 1.2);
  const stat = (base: number) => 10 + Math.floor(base * level / 50);
  return {
    HP: hp, maxHP: hp,
    Speed: stat(baseStats.baseSpeed), Attack: stat(baseStats.baseAttack),
    Defense: stat(baseStats.baseDefense), SpecialAttack: stat(baseStats.baseSpAttack),
    SpecialDefense: stat(baseStats.baseSpDefense),
  };
}

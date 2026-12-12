export function calculateModifiedStat(base: number, stage: number) {
  const whole = Math.floor(base);
  return Math.floor(whole * Math.max(2, 2 + stage) / Math.max(2, 2 - stage));
}

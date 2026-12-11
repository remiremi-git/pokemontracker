export function getNextTurnOptions(
  participantCount: number,
  completed: readonly number[],
  activeIndex: number,
) {
  const completedAfterConfirm = activeIndex >= 0 && activeIndex < participantCount && !completed.includes(activeIndex)
    ? [...completed, activeIndex]
    : [...completed];
  const eligibleIndices = Array.from({ length: participantCount }, (_, index) => index)
    .filter((index) => !completedAfterConfirm.includes(index));

  return { eligibleIndices, completedAfterConfirm };
}

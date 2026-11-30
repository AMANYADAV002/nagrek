/** A readable name for a food budget. The numbers stay the stored range. */
export function purseTier(budget: [number, number]): string {
  const top = budget[1];
  if (top <= 400) return "Street";
  if (top <= 800) return "Casual";
  if (top <= 1500) return "Sit-down";
  return "Feast";
}

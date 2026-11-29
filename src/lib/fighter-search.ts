// Whether a corner of /enfrentamiento should ask /api/fighters/search for what
// its box holds. Not for an empty box, nor for the fighter already chosen (the
// box shows its name): that search reopened the list on landing (s22, 29-nov).
export function shouldSearchFighter(query: string, selectedName: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  return trimmed !== selectedName.trim();
}

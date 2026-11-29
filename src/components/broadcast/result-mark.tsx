// Result marks: shape + letter, never colour alone (DESIGN rule 4).
// V = filled, D = hollow, draw and no contest = hollow on the rule colour.
export type FightResult = "win" | "loss" | "draw" | "nc";

export const MARK: Record<FightResult, { cls: string; letter: string; label: string }> = {
  win: { cls: "res res--v", letter: "V", label: "Victoria" },
  loss: { cls: "res res--d", letter: "D", label: "Derrota" },
  draw: { cls: "res res--n", letter: "E", label: "Empate" },
  nc: { cls: "res res--n", letter: "NC", label: "Sin resultado" },
};

/** `label` / `title` override the mark's own word (a streak square says rival and date). */
export function ResultMark({
  result,
  label,
  title,
  role,
}: {
  result: FightResult;
  label?: string;
  title?: string;
  role?: "img";
}) {
  const m = MARK[result];
  return (
    <span className={m.cls} role={role} title={title} aria-label={label ?? m.label}>
      {m.letter}
    </span>
  );
}

/** Streak in squares, newest first (the first one weighs more in the CSS). */
export function Racha({ results, label }: { results: FightResult[]; label: string }) {
  if (results.length === 0) return null;
  return (
    <ol className="racha" aria-label={label}>
      {results.map((result, i) => (
        <li key={i}>
          <ResultMark result={result} />
        </li>
      ))}
    </ol>
  );
}

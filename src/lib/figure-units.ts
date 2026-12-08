// «La sala», «Así acabó la última»: a figure written as one string («27 %»,
// «3 h 10 min», «4 · 1 · 9») split for drawing as the mock-up does, with the
// units small and the separators tight (maqueta-envivo, 8-dic-2026). Pure.

export type FigurePiece = { text: string; unit?: true };

const NUMBER = /^[\d:.,]+$/;

export function splitFigureUnits(figure: string): FigurePiece[] {
  const tokens = figure.trim().split(/\s+/).filter(Boolean);
  const out: FigurePiece[] = [];
  for (const token of tokens) {
    const last = out[out.length - 1];
    if (token === "·") {
      // A tight separator: glued to the number before it, the next one glues to it.
      if (last && !last.unit) last.text += "·";
      else out.push({ text: "·" });
      continue;
    }
    if (NUMBER.test(token)) {
      if (last && !last.unit && last.text.endsWith("·")) last.text += token;
      else out.push({ text: last ? ` ${token}` : token });
      continue;
    }
    out.push({ text: token, unit: true });
  }
  return out;
}

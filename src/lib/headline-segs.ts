// A headline written from the data, in pieces: plain text, or a figure that
// goes in <b>. «Entonación» B (owner, 28-nov, final/v2/entonacion-titulares.html):
// the CSS paints a headline's figures in red (the key figure); the generator
// says which figure is about belts or champions (gold) and which only frames
// another one («5 de los 6»: the 6 in plain ink). Never guessed from the text.

// d-7 «A + C»: «blue» is the rival's side of a duel (`b.t-blue`, ficha-foco.css).
export type FigureTone = "key" | "belt" | "plain" | "blue";
export type HeadSeg = string | { b: string; tone?: FigureTone };

/** «A, B y C» for pieces: each item is a run of segments. */
export function joinSegs(items: HeadSeg[][]): HeadSeg[] {
  const out: HeadSeg[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? " y " : ", ");
    out.push(...item);
  });
  return out;
}

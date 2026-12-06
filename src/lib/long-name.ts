// banderas, apellidos largos (the owner, 6-dic: option 3 «apretar la letra» of
// docs/experiments/2026-12-06-fallos-1105/banderas.html §4). The fighter page's
// h1 split «DANIYALBEKOV» into «DANIYALBEKO» + «V» at 1440 and 1024. A name
// whose longest word has LONG_WORD letters or more takes the Saira at 50 %
// width (and, as a net, shrinks with --n): ficha.css, `.fh__name[data-long]`.

/** From this many letters in one word, the name's letters narrow. */
export const LONG_WORD = 11;

/** Letters of the longest word of a name (hyphens split words; apostrophes and dots do not count). */
export function longestWordLength(name: string): number {
  return name
    .split(/[\s-]+/)
    .map((word) => word.replace(/[^\p{L}]/gu, "").length)
    .reduce((max, n) => Math.max(max, n), 0);
}

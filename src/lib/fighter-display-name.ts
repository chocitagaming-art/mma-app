import { formatWeightClass } from "@/lib/format";

// u-i6e (1-dic-2026): how a fighter's name is shown where two real people
// share it (Bruno Silva «Bulldog», flyweight, and Bruno Silva «Blindado»,
// middleweight). The query decides WHO is a homonym (homonymWeightClassSql in
// queries/current-weight-class.ts hands a weight class only then); this file
// only decides how it reads. Used by the search boxes, the /fighters list and
// the profile (h1 and <title>). NOT on the fight card: its row already says the
// bout's weight class.

/** Separator between the name and its weight class: «Bruno Silva · Peso Mosca». */
export const HOMONYM_SEPARATOR = " · ";

/**
 * The Spanish weight class that tells a homonym apart, or null when the fighter
 * has no namesake (the query sends null for them).
 */
export function homonymSuffix(homonymWeightClass: string | null | undefined): string | null {
  if (!homonymWeightClass || !homonymWeightClass.trim()) {
    return null;
  }
  return formatWeightClass(homonymWeightClass);
}

/** «Bruno Silva · Peso Mosca» for a homonym; the plain name for everybody else. */
export function fighterDisplayName(
  name: string,
  homonymWeightClass: string | null | undefined,
): string {
  const suffix = homonymSuffix(homonymWeightClass);
  return suffix ? `${name}${HOMONYM_SEPARATOR}${suffix}` : name;
}

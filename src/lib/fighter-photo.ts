import { localBody, type BodyFit } from "@/lib/local-bodies";

// Elección de la foto de cuerpo entero (Ronda B). Dos cadenas de prioridad:
// - "standing-first" (combates y /enfrentamiento): standing_body_url (foto de
//   pie recortada) → full_body_url → null (el componente cae al headshot).
// - "full-first" (ficha del luchador): full_body_url PRIMERO —la ficha aprobada
//   no cambia de foto— y standing solo como respaldo si falta la full body.
export type BodyPhotoPreference = "standing-first" | "full-first";

export function pickBodyPhotoUrl(
  preference: BodyPhotoPreference,
  standingBodyUrl: string | null | undefined,
  fullBodyUrl: string | null | undefined,
): string | null {
  const standing = standingBodyUrl ?? null;
  const full = fullBodyUrl ?? null;

  return preference === "standing-first" ? (standing ?? full) : (full ?? standing);
}

// The body photo that is painted and its fit, in ONE place (the fighter page,
// the face-off corners and the pound-for-pound rows of /clasificacion): a
// curated local body (local-bodies.ts) wins over the database; ufc.com's
// athlete_bio_full_body cut (head to mid-thigh) is anchored to the top and
// fills its box, anything else (standing, whole figure) stands on the bottom.
export type BodyPhoto = { src: string; fit: BodyFit };

export function pickBodyPhoto(name: string, url: string | null | undefined): BodyPhoto | null {
  const local = localBody(name);
  if (local) return { src: local.src, fit: local.fit };
  if (!url) return null;
  return { src: url, fit: isBioCut(url) ? "cover-top" : "contain-bottom" };
}

/** ufc.com's bio cut: head to mid-thigh, 460×700 (`full_body_url`, despite the name). */
function isBioCut(url: string | null | undefined): boolean {
  return url?.includes("athlete_bio_full_body") ?? false;
}

type BodyUrls = {
  fullBodyUrl?: string | null;
  standingBodyUrl?: string | null;
  standingBodyUrlL?: string | null;
  standingBodyUrlR?: string | null;
};

/**
 * The fighter from the waist up (final/v2, the home's hero and the upcoming
 * event): the bio cut over the standing figure (185×649: small on desktop). A
 * corner picks the standing photo first whenever there is one, so it is left
 * out. Without a bio cut, unchanged.
 */
export function toHalfBody<T extends BodyUrls>(fighter: T): T {
  if (!isBioCut(fighter.fullBodyUrl)) return fighter;
  return { ...fighter, standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null };
}

/**
 * [n-30] Both corners from the waist up and with the SAME kind of photo: the
 * bio cut when both have it; the standing one when only one does and both have
 * that. With no kind in common, each keeps the best it has.
 */
export function halfBodyPair<T extends BodyUrls>(red: T, blue: T): [T, T] {
  const standing = (f: T) => Boolean(f.standingBodyUrl ?? f.standingBodyUrlL ?? f.standingBodyUrlR);
  const onlyOneBio = isBioCut(red.fullBodyUrl) !== isBioCut(blue.fullBodyUrl);
  if (onlyOneBio && standing(red) && standing(blue)) return [red, blue];
  return [toHalfBody(red), toHalfBody(blue)];
}

/**
 * [crece-6] Both corners whole, from head to feet, and with the SAME kind of
 * photo: the standing one when both have it; the bio cut when only one stands
 * and both have a bio. With no kind in common, each keeps the best it has.
 */
export function fullBodyPair<T extends BodyUrls>(red: T, blue: T): [T, T] {
  const standing = (f: T) => Boolean(f.standingBodyUrl ?? f.standingBodyUrlL ?? f.standingBodyUrlR);
  if (standing(red) === standing(blue)) return [red, blue];
  if (!isBioCut(red.fullBodyUrl) || !isBioCut(blue.fullBodyUrl)) return [red, blue];
  return [toHalfBody(red), toHalfBody(blue)];
}

// --- F1 Tanda 4: espejo DEFINITIVO del cara a cara ---------------------------
// La foto standing de ufc.com mira a un lado según la ESQUINA en la que el
// luchador combatió (token en la URL): roja -> _L_ (mira a la DERECHA), azul ->
// _R_ (mira a la IZQUIERDA). Guardamos cada dirección por separado (migración
// 019); en el cara a cara cada esquina elige la suya para que los dos SE MIREN.
export type Corner = "red" | "blue";

// Dirección a la que mira una URL standing, según su token _L_/_R_.
function standingToken(url: string | null | undefined): "L" | "R" | null {
  if (!url) return null;
  const match = url.match(/_([LR])_\d/);
  return match ? (match[1] as "L" | "R") : null;
}

export type CornerPhoto = { url: string | null; mirror: boolean };

// Elige la foto de cuerpo correctamente orientada para una esquina del cara a
// cara. La roja quiere la variante _L_ (mira a la derecha, hacia el centro); la
// azul quiere la _R_. Prioridad (máxima info, sin degradar la pareja):
//   1. standing de la dirección exacta -> facing y logo correctos (sin espejo).
//   2. standing de la dirección opuesta ESPEJADA -> facing correcto, logo
//      invertido (último recurso mientras falte esa dirección).
//   3. standing legada (columna única) -> espejo si su token mira al lado malo.
//   4. full body (ficha bio) -> mismo trato por token.
// Devuelve { url, mirror }. mirror=true => aplicar scaleX(-1) a la imagen.
export function pickCornerBodyPhoto(
  corner: Corner,
  opts: {
    standingL?: string | null;
    standingR?: string | null;
    standing?: string | null;
    fullBody?: string | null;
  },
): CornerPhoto {
  const want: "L" | "R" = corner === "red" ? "L" : "R";
  const l = opts.standingL ?? null;
  const r = opts.standingR ?? null;

  const exact = want === "L" ? l : r;
  if (exact) return { url: exact, mirror: false };

  const opposite = want === "L" ? r : l;
  if (opposite) return { url: opposite, mirror: true };

  const legacy = opts.standing ?? null;
  if (legacy) {
    const token = standingToken(legacy);
    return { url: legacy, mirror: token != null && token !== want };
  }

  const full = opts.fullBody ?? null;
  if (full) {
    const token = standingToken(full);
    return { url: full, mirror: token != null && token !== want };
  }

  return { url: null, mirror: false };
}

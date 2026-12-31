// [crece-2] A fighter's photo for the share cards: the same choice as the
// face-off (curated local body → corner's body → face → silhouette), brought
// here, trimmed of its transparent margin and measured, so draw.tsx knows where
// the head really is. A photo that fails goes to the next one: a card never
// fails for a photo.

import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { pickBodyPhoto, pickBodyPhotoUrl, pickCornerBodyPhoto, type BodyPhotoPreference, type Corner } from "@/lib/fighter-photo";
import { inferFighterGender, silhouetteBody } from "@/lib/fighter-silhouette";
import { hdHeadshotUrl } from "@/lib/headshot-hd";
import { hasBackdrop, localHeadshot, localHeadshotOverride } from "@/lib/local-headshots";

/** `full`: head to feet. `half`: head to mid-thigh. `bust`: a face. */
export type FigureKind = "full" | "half" | "bust";
export type Figure = { src: string; width: number; height: number; kind: FigureKind };

export type PhotoFighter = {
  name: string;
  headshotUrl?: string | null;
  fullBodyUrl?: string | null;
  standingBodyUrl?: string | null;
  standingBodyUrlL?: string | null;
  standingBodyUrlR?: string | null;
};

export type PhotoCandidate = { src: string; kind: FigureKind; mirror: boolean; silhouette?: boolean };

/** Every photo to try, best first. Pure: the test reads it without the network. */
export function photoCandidates(
  fighter: PhotoFighter,
  opts: { corner: Corner | null; preference: BodyPhotoPreference; division: string | null },
): PhotoCandidate[] {
  const out: PhotoCandidate[] = [];
  const cornerPhoto = opts.corner
    ? pickCornerBodyPhoto(opts.corner, {
        standingL: fighter.standingBodyUrlL,
        standingR: fighter.standingBodyUrlR,
        standing: fighter.standingBodyUrl,
        fullBody: fighter.fullBodyUrl,
      })
    : null;
  const url = cornerPhoto ? cornerPhoto.url : pickBodyPhotoUrl(opts.preference, fighter.standingBodyUrl, fighter.fullBodyUrl);
  const body = pickBodyPhoto(fighter.name, url);
  if (body) {
    out.push({
      src: body.src,
      kind: body.fit === "cover-top" ? "half" : "full",
      // a curated body has no direction of its own
      mirror: body.src === url && (cornerPhoto?.mirror ?? false),
    });
  }
  const face = localHeadshotOverride(fighter.name) ?? fighter.headshotUrl ?? localHeadshot(fighter.name);
  // a photo with its own background looks like a sticker on the cage: the silhouette is better
  if (face && !hasBackdrop(fighter.name, fighter.headshotUrl ?? null)) {
    const hd = hdHeadshotUrl(face);
    if (hd) out.push({ src: hd, kind: "bust", mirror: false });
    out.push({ src: face, kind: "bust", mirror: false });
  }
  out.push({ src: silhouetteBody(inferFighterGender(fighter.name, opts.division)), kind: "half", mirror: false, silhouette: true });
  return out;
}

const PHOTO_TIMEOUT_MS = 4_000;
const PHOTO_MAX_BYTES = 8_000_000;
/** Where every photo of the base comes from (31-dic-2026): our server asks nobody else. */
const PHOTO_HOSTS = new Set(["ufc.com", "www.ufc.com", "a.espncdn.com"]);
const PUBLIC_FIGHTERS = path.join(process.cwd(), "public", "fighters");

async function readPhoto(src: string): Promise<Buffer> {
  if (src.startsWith("/fighters/")) {
    return readFile(path.join(PUBLIC_FIGHTERS, path.basename(src)));
  }
  const url = URL.canParse(src) ? new URL(src) : null;
  if (url?.protocol !== "https:" || !PHOTO_HOSTS.has(url.hostname)) throw new Error("not one of our photo hosts");
  const response = await fetch(src, {
    signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
    headers: { "User-Agent": "MMAStatusBot/1.0 (+https://mmastatus.app)" },
    // the card itself is what is kept (Cache-Control in draw.tsx)
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`photo ${response.status}`);
  if (Number(response.headers.get("content-length")) > PHOTO_MAX_BYTES) throw new Error("photo too big");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error("photo too big");
  return bytes;
}

/** Bottom fade for a bust. */
function mask(width: number, height: number): Buffer {
  const fill = `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".68" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${fill}</defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
}

/** Tallest a figure is ever drawn (draw.tsx), so the picture inside is no bigger. */
const DRAWN_MAX = 780;

export async function toFigure(bytes: Buffer, candidate: PhotoCandidate, dark: boolean): Promise<Figure> {
  // trim() throws on a picture that is all one colour: that is not a photo either
  const trimmed = await sharp(bytes).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 12 }).png().toBuffer();
  let image = sharp(trimmed).resize({ height: DRAWN_MAX, withoutEnlargement: true });
  if (candidate.mirror) image = image.flop();
  if (candidate.silhouette) {
    // ufc.com's is almost black, for a light page: over the cage nobody saw it
    const grey = dark ? 30 : 62;
    image = image.linear([0, 0, 0, 1], [grey, grey, grey + 7, 0]);
  } else if (dark) image = image.modulate({ brightness: 0.36, saturation: 0.4 });
  let { data, info } = await image.png().toBuffer({ resolveWithObject: true });
  if (candidate.kind === "bust") {
    ({ data, info } = await sharp(data)
      .composite([{ input: mask(info.width, info.height), blend: "dest-in" }])
      .png()
      .toBuffer({ resolveWithObject: true }));
  }
  return { src: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height, kind: candidate.kind };
}

export async function loadFigure(
  fighter: PhotoFighter,
  opts: { corner: Corner | null; preference: BodyPhotoPreference; division: string | null; dark?: boolean },
): Promise<Figure | null> {
  for (const candidate of photoCandidates(fighter, opts)) {
    try {
      return await toFigure(await readPhoto(candidate.src), candidate, opts.dark ?? false);
    } catch (error) {
      console.error(`[share-card] photo skipped (${candidate.kind}) of ${fighter.name}:`, error instanceof Error ? error.message : error);
    }
  }
  return null;
}

"use client";

import { useState } from "react";

import { FighterHeadshot } from "@/components/fighter-headshot";
import { pickBodyPhoto } from "@/lib/fighter-photo";

// The pound-for-pound row's photo on /clasificacion (owner's option B, 28-nov,
// final/v2/clasificacion-medio-cuerpo.html): ufc.com's body shot
// (fighters.full_body_url, a 460×700 transparent PNG from the head to mid-
// thigh) cut at the waist, so a champion's belt shows. The cell clips it and
// clasificacion.css fades its bottom with a mask.
//
// The chain, pickBodyPhoto's (lib/fighter-photo.ts), the one
// fighter-full-body.tsx uses too: a curated local body (local-bodies.ts) →
// full_body_url → the face cut-out every other row wears
// (FighterHeadshot, which itself falls back to the silhouette and then the
// initials). No broken image, no empty cell.
//
// A plain <img>, as fighter-full-body.tsx: images are unoptimized, so
// next/image would add nothing. width/height are the ufc.com file's own, and
// the CSS fixes the box to that ratio (aspect-ratio + object-fit), so the row
// never moves when the photo arrives, whatever file comes back.
// 🪤 An error BEFORE hydration never reaches onError (hd-img.tsx): the ref
// treats a finished image with no pixels as a failure too.

// The body shot's own size (ufc.com athlete_bio_full_body).
const BODY_WIDTH = 460;
const BODY_HEIGHT = 700;

export function RankingBodyPhoto({
  name,
  fullBodyUrl,
  headshotUrl,
  division,
  eager,
  faceSizes,
  faceClassName,
  faceImageClassName,
}: {
  name: string;
  fullBodyUrl: string | null | undefined;
  headshotUrl: string | null;
  division: string;
  // The first rows are on screen when the page lands: no lazy for them.
  eager: boolean;
  // The face fallback, exactly as the row would paint it.
  faceSizes: string;
  faceClassName: string;
  faceImageClassName?: string;
}) {
  const body = pickBodyPhoto(name, fullBodyUrl);
  const url = body?.src ?? null;
  const [failedFor, setFailedFor] = useState<string | null>(null);

  if (url && failedFor !== url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={url}
        src={url}
        alt={`Foto de medio cuerpo de ${name}`}
        width={BODY_WIDTH}
        height={BODY_HEIGHT}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="rk__body"
        data-fit={body?.fit}
        onError={() => setFailedFor(url)}
        ref={(img) => {
          if (img && img.complete && img.naturalWidth === 0 && img.currentSrc) setFailedFor(url);
        }}
      />
    );
  }

  return (
    <FighterHeadshot
      name={name}
      headshotUrl={headshotUrl}
      division={division}
      variant="cutout"
      quality="hd"
      sizes={faceSizes}
      className={faceClassName}
      imageClassName={faceImageClassName}
    />
  );
}

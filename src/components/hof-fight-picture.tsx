"use client";

import Image from "next/image";
import { useState } from "react";

import { HofPhoto, useHofPhoto } from "@/components/hof-photo";
import { cornerLabels, fightPicture, resolveHofPhotoUrl } from "@/lib/hall-of-fame-display";
import type { HofInductee } from "@/lib/queries/hall-of-fame";

// The image on top of a Fight Wing poster (salon-peleas, 28-nov-2026,
// final/v2/salon-de-la-fama.html): the event's poster or the photo of the
// fight, or, when there is none or it shows other fighters, the two corners
// face to face. What to paint is decided in lib/hall-of-fame-display.ts
// (fightPicture); here only one thing can change it: a poster that fails to
// load falls back to the two faces (and a face that fails, to the silhouette,
// inside HofPhoto). Decorative: the names are written right under it.
// Spans only: it sits inside a <button> when the fight has no id.

function Faces({ inductee, label }: { inductee: HofInductee; label: string }) {
  const labels = cornerLabels(inductee);
  const urlA = resolveHofPhotoUrl(inductee.cornerAName, inductee.cornerAHeadshot);
  const urlB = resolveHofPhotoUrl(inductee.cornerBName, inductee.cornerBHeadshot);
  const photoA = useHofPhoto(urlA, "framed");
  const photoB = useHofPhoto(urlB, "framed");
  return (
    <span className="cartel__img cartel__img--cc" aria-hidden="true">
      <span className="cartel__src">{label}</span>
      <span className="cartel__cc-a">
        <HofPhoto name={labels.a ?? "—"} photo={photoA} variant="corner" />
      </span>
      <span className="cartel__cc-b">
        <HofPhoto name={labels.b ?? "—"} photo={photoB} variant="corner" />
      </span>
    </span>
  );
}

export function HofFightPicture({ inductee }: { inductee: HofInductee }) {
  const picture = fightPicture(inductee);
  // The URL that failed (not a flag): a different poster gets its own chance.
  const [failed, setFailed] = useState<string | null>(null);
  if (picture.kind === "faces" || picture.src === failed) {
    return <Faces inductee={inductee} label="Cara a cara" />;
  }
  return (
    <span className="cartel__img" aria-hidden="true">
      <span className="cartel__src">{picture.label}</span>
      {/* next/image re-fires a load error that happened before hydration.
          unoptimized on purpose: upload.wikimedia.org is not in
          remotePatterns, so the optimizer (if it is ever turned back on)
          would refuse the event posters. */}
      <Image
        src={picture.src}
        alt=""
        fill
        unoptimized
        sizes="(min-width: 1100px) 230px, (min-width: 640px) 30vw, 70vw"
        onError={() => setFailed(picture.src)}
      />
    </span>
  );
}

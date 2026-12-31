"use client";

import Image from "next/image";
import { useState } from "react";

import {
  inferFighterGender,
  silhouetteHeadshot,
} from "@/lib/fighter-silhouette";
import { HdImg } from "@/components/hd-img";
import { retryUrl, useStuckPhoto } from "@/components/use-stuck-photo";
import { headshotSrcSet } from "@/lib/headshot-hd";
import { localHeadshot, localHeadshotOverride } from "@/lib/local-headshots";
import { cn } from "@/lib/utils";

type FighterHeadshotProps = {
  name: string;
  headshotUrl: string | null;
  // División o clase de peso del luchador (texto UFC o slug de rankings), solo
  // para elegir la silueta de fallback por género. Opcional: los call sites sin
  // dato (buscadores, pesajes, Salón) caen a la silueta masculina.
  division?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  // "square": the framed thumbnail used across the app. "cutout": no frame at
  // all, the transparent ufc.com PNG standing on its baseline (object-contain,
  // anchored to the bottom); the caller sizes and positions it via className.
  // "relief" (s22, the /fighters cards): like the cutout, but the photo COVERS
  // its box from the bottom (full height, the sides cut by the box), so the head
  // can break out over the card's frame.
  variant?: "square" | "cutout" | "relief";
  // Overrides the `sizes` hint derived from `size` (the cutout has no fixed size).
  // With the HD srcset it is what picks the file: give the width the PICTURE is
  // painted at (a 1.6:1 face covering a square box is 1.6 × the box wide), not
  // the box.
  sizes?: string;
  // R5 (18-oct-2026): whether to offer the full-size ufc.com original next to
  // the stored 256×160 copy (srcset, see src/lib/headshot-hd.ts). "auto" = only
  // the big sizes (lg/xl); "hd" forces it (the /fighters cards); "base" never.
  // Only the URL from the database is upgraded, never a curated local file.
  quality?: "auto" | "hd" | "base";
  className?: string;
  imageClassName?: string;
  priority?: boolean;
};

// Width the picture is painted at in each square box: the 1.6:1 ufc.com face
// covers the box, so it is 1.6 × the box wide. Only used to pick from the HD
// srcset (next/image with images.unoptimized ignores `sizes` altogether).
const hdSizes = {
  sm: "77px",
  md: "102px",
  lg: "179px",
  xl: "358px",
} as const;

const sizeClasses = {
  sm: "size-12",
  md: "size-16",
  lg: "size-28",
  xl: "size-56",
} as const;

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function FighterHeadshot({
  name,
  headshotUrl,
  division = null,
  size = "md",
  variant = "square",
  sizes,
  className,
  imageClassName,
  priority = false,
  quality = "auto",
}: FighterHeadshotProps) {
  // Failures are remembered PER URL, so a new photo (another fighter in the
  // same slot) starts the chain again instead of inheriting a fallback.
  const [hdFailedFor, setHdFailedFor] = useState<string | null>(null);
  const [imageFailedFor, setImageFailedFor] = useState<string | null>(null);
  // The silhouette too: another fighter in the same slot may need the other
  // file (male/female), so one failed silhouette must not skip theirs.
  const [silhouetteFailedFor, setSilhouetteFailedFor] = useState<string | null>(null);
  const initials = getInitials(name);
  // Prioridad: override curado (color) > BD > fallback curado. El override cubre
  // headshots ausentes o malos (p.ej. la cabeza B/N de Forrest en la BD).
  const override = localHeadshotOverride(name);
  const resolvedUrl = override ?? headshotUrl ?? localHeadshot(name);
  const imageFailed = resolvedUrl != null && imageFailedFor === resolvedUrl;
  // The chain is HD original → the stored URL → silhouette → initials. 🪤 The
  // second step is the point: an original that does not exist (or that ufc.com
  // stops serving) must fall back to the face that loads today, NEVER straight
  // to the silhouette.
  const wantsHd = quality === "hd" || (quality === "auto" && (size === "lg" || size === "xl"));
  const srcSet =
    wantsHd && override == null && headshotUrl && resolvedUrl === headshotUrl
      ? headshotSrcSet(headshotUrl)
      : undefined;
  // [base-7] A photo that neither loads nor fails: the silhouette stands in and
  // the photo is asked for again, without the heavier original.
  const { boxRef, waiting, attempt } = useStuckPhoto(imageFailed ? null : resolvedUrl);
  // Never half a photo over the silhouette.
  const pendingClass = waiting ? "opacity-0" : undefined;
  const useSrcSet = srcSet != null && hdFailedFor !== resolvedUrl && attempt === 0;
  // Sin foto: silueta oficial de UFC (gender-aware) en vez de iniciales; las
  // iniciales quedan como último recurso si la propia silueta fallara.
  const silhouetteSrc = silhouetteHeadshot(inferFighterGender(name, division));
  const silhouetteFailed = silhouetteFailedFor === silhouetteSrc;

  const imageSizes =
    sizes ??
    (size === "sm" ? "48px" : size === "md" ? "64px" : size === "lg" ? "112px" : "224px");
  const srcSetSizes = sizes ?? hdSizes[size];
  const isCutout = variant === "cutout" || variant === "relief";
  const fitClass =
    variant === "cutout"
      ? "object-contain object-bottom"
      : variant === "relief"
        ? "object-cover object-bottom"
        : "object-cover object-top";
  // ufc.com's athlete_bio_full_body shots (~60 fighters) are a tall head-to-thigh
  // cut: contained, they shrink to a small doll in a row of faces. In the cutout
  // they fill the box from the top instead (head to waist, cut on the baseline),
  // the same split fighter-full-body.tsx makes for the profile hero.
  const photoFitClass =
    isCutout && resolvedUrl?.includes("athlete_bio_full_body")
      ? "object-cover object-top"
      : fitClass;

  return (
    <div
      key={resolvedUrl ?? name}
      ref={boxRef}
      className={cn(
        isCutout
          ? "relative"
          : cn("relative overflow-hidden rounded-md border border-border bg-muted", sizeClasses[size]),
        className,
      )}
    >
      {resolvedUrl && !imageFailed && useSrcSet && srcSet ? (
        <HdImg
          src={resolvedUrl}
          srcSet={srcSet}
          sizes={srcSetSizes}
          alt={`Foto de ${name}`}
          priority={priority}
          className={cn("absolute inset-0 h-full w-full text-transparent", photoFitClass, imageClassName, pendingClass)}
          onHdFail={() => setHdFailedFor(resolvedUrl)}
        />
      ) : resolvedUrl && !imageFailed ? (
        <Image
          src={retryUrl(resolvedUrl, attempt)}
          alt={`Foto de ${name}`}
          fill
          preload={priority}
          sizes={imageSizes}
          className={cn(photoFitClass, imageClassName, pendingClass)}
          onError={() => setImageFailedFor(resolvedUrl)}
        />
      ) : null}
      {resolvedUrl && !imageFailed && !waiting ? null : !silhouetteFailed ? (
        <Image
          src={silhouetteSrc}
          // Standing in for a photo still on its way, which already has the name.
          alt={waiting ? "" : `Silueta de ${name} (sin foto)`}
          data-stand-in={waiting ? "" : undefined}
          fill
          preload={priority}
          sizes={imageSizes}
          className={cn(fitClass, imageClassName)}
          onError={() => setSilhouetteFailedFor(silhouetteSrc)}
        />
      ) : (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center text-center",
            isCutout ? "items-end pb-[12%]" : "bg-secondary",
          )}
        >
          <span
            className={cn(
              "font-display font-bold tracking-wide text-muted-foreground",
              size === "sm"
                ? "text-sm"
                : size === "md"
                  ? "text-base"
                  : size === "lg"
                    ? "text-2xl"
                    : "text-5xl",
            )}
          >
            {initials}
          </span>
        </div>
      )}
    </div>
  );
}

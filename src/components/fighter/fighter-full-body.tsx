"use client";

import Image from "next/image";
import { useState } from "react";

import { FighterHeadshot } from "@/components/fighter-headshot";
import {
  pickBodyPhoto,
  pickBodyPhotoUrl,
  pickCornerBodyPhoto,
  type BodyPhotoPreference,
  type Corner,
} from "@/lib/fighter-photo";
import { inferFighterGender, silhouetteBody } from "@/lib/fighter-silhouette";
import { localBody } from "@/lib/local-bodies";
import { hasBackdrop, localHeadshot, localHeadshotOverride } from "@/lib/local-headshots";
import { cn } from "@/lib/utils";

type FighterFullBodyProps = {
  name: string;
  fullBodyUrl: string | null;
  // Foto "standing" (Ronda B). Opcional: el backfill corre en paralelo y los
  // callers antiguos pueden no tenerla aún.
  standingBodyUrl?: string | null;
  // F1 Tanda 4: variantes direccionales de la foto standing (migración 019).
  // _l mira a la derecha (esquina roja), _r mira a la izquierda (esquina azul).
  standingBodyUrlL?: string | null;
  standingBodyUrlR?: string | null;
  // Esquina del cara a cara. Cuando se pasa, la foto standing se elige por
  // dirección (roja=_l, azul=_r) y se espeja si hace falta para que se miren.
  // Sin `corner` (ficha del luchador) el comportamiento es el de siempre.
  corner?: Corner;
  headshotUrl: string | null;
  // División o clase de peso (texto UFC o slug), solo para elegir la silueta de
  // fallback por género cuando el luchador no tiene ninguna foto.
  division?: string | null;
  // Cadena de prioridad de la foto (ver pickBodyPhotoUrl). "full-first" por
  // defecto: la ficha del luchador conserva exactamente su foto aprobada.
  preference?: BodyPhotoPreference;
  // "hero": hero de la ficha (next/image, alturas propias, sombra de suelo).
  // "embed": el caller fija la altura vía className (anti-CLS), <img> nativo.
  variant?: "hero" | "stage" | "embed";
  // "embed" only: the native <img>'s loading. "lazy" when the box sits below
  // the first screen (the next bout on the fighter page); the headshot fallback
  // is a next/image, lazy already unless it has priority.
  loading?: "lazy" | "eager";
  /** «high» for the photo that is the first screen's LCP (the home hero). */
  fetchPriority?: "high" | "low" | "auto";
  className?: string;
};

// Foto de cuerpo entero estilo ufc.com. Única fuente para la ficha (hero), el
// tale-of-the-tape del combate y las esquinas de /enfrentamiento (embed).
// Si la URL elegida es NULL o falla la carga, degradamos al headshot (que a su
// vez cae a su silueta/iniciales). Si TAMPOCO hay headshot, mostramos la silueta
// oficial de UFC de cuerpo entero (gender-aware, servida desde /public — la BD
// se mantiene limpia de placeholders a propósito; ver fighter-silhouette.ts).
// <img> nativo en "embed" siguiendo el precedente de CountryFlag (evita
// remotePatterns; la CSP ya permite img-src https:).
export function FighterFullBody({
  name,
  fullBodyUrl,
  standingBodyUrl = null,
  standingBodyUrlL = null,
  standingBodyUrlR = null,
  corner,
  headshotUrl,
  division = null,
  preference = "full-first",
  variant = "embed",
  loading,
  fetchPriority,
  className,
}: FighterFullBodyProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [silhouetteFailed, setSilhouetteFailed] = useState(false);
  // Override curado (local-bodies) con prioridad sobre la BD: cubre luchadores
  // sin full/standing en BD (p.ej. Forrest Griffin) o con foto mala.
  const local = localBody(name);
  // F1: en el cara a cara (corner definido) elegimos la variante direccional y
  // su flag de espejo; en la ficha (sin corner) se conserva la cadena de siempre.
  const cornerPhoto =
    corner != null && !local
      ? pickCornerBodyPhoto(corner, {
          standingL: standingBodyUrlL,
          standingR: standingBodyUrlR,
          standing: standingBodyUrl,
          fullBody: fullBodyUrl,
        })
      : null;
  // The curated body (local-bodies) first, then the chain above; the fit
  // comes with it (pickBodyPhoto, shared with the /clasificacion rows).
  const dbPhoto = pickBodyPhoto(
    name,
    cornerPhoto ? cornerPhoto.url : pickBodyPhotoUrl(preference, standingBodyUrl, fullBodyUrl),
  );
  const dbPhotoUrl = dbPhoto?.src ?? null;
  // Sin foto de cuerpo utilizable (NULL o que falló en cargar) Y sin headshot al
  // que degradar: silueta oficial de UFC de cuerpo entero. Se renderiza por la
  // misma ruta que una foto real (con sombra y "suelo" en el hero), como en
  // ufc.com. Si la propia silueta fallara, degradamos al headshot (iniciales).
  const hasHeadshot = Boolean(
    localHeadshotOverride(name) ?? headshotUrl ?? localHeadshot(name),
  );
  const usableDbPhotoUrl = imageFailed ? null : dbPhotoUrl;
  const silhouetteUrl =
    usableDbPhotoUrl == null && !hasHeadshot && !silhouetteFailed
      ? silhouetteBody(inferFighterGender(name, division))
      : null;
  const photoUrl = usableDbPhotoUrl ?? silhouetteUrl;
  const isSilhouette = photoUrl != null && photoUrl === silhouetteUrl;
  const showPhoto = photoUrl != null;
  // F1: espejar horizontalmente solo cuando mostramos la foto de BD elegida por
  // esquina y su dirección real no coincide con la esquina (la silueta/headshot
  // no se espejan; no tienen orientación).
  const mirror =
    (cornerPhoto?.mirror ?? false) &&
    usableDbPhotoUrl != null &&
    photoUrl === usableDbPhotoUrl;
  const handleImageError = () =>
    isSilhouette ? setSilhouetteFailed(true) : setImageFailed(true);
  const altText = isSilhouette
    ? `Silueta de ${name} (sin foto)`
    : `Foto de cuerpo entero de ${name}`;
  // Encuadre explícito en vez de inferirlo del substring de la URL: los cuerpos
  // curados (local-bodies) traen su propio fit; la silueta oficial usa el mismo
  // recorte cabeza-muslo de ufc.com (cover-top); para las fotos de BD seguimos
  // distinguiendo el recorte oficial de ufc.com (athlete_bio_full_body =
  // cabeza-muslo → cover-top) del resto (standing/cuerpo entero → contain-bottom).
  const bodyFit = isSilhouette ? "cover-top" : (dbPhoto?.fit ?? "contain-bottom");

  // "stage" (s22, the fighter page's presentation, final/ficha.html): the box
  // is the CALLER's (ficha.css sizes it: the stage's height on desktop, a
  // capped frame on a phone or tablet), so nothing jumps while the photo
  // loads. The photo fills it the same way as in the hero.
  if (variant === "stage") {
    if (!showPhoto) {
      // luch-1: no body photo (the legends). The bust goes big and melts into
      // the cage (ficha.css, .fh__face): no frame, no corners. A photo with its
      // own background fades on its four sides instead.
      const backdrop = hasBackdrop(name, headshotUrl);
      return (
        <div className="fh__frame fh__frame--face">
          <div className={backdrop ? "fh__face fh__face--full" : "fh__face"}>
            <FighterHeadshot
              name={name}
              headshotUrl={headshotUrl}
              division={division}
              variant="relief"
              quality="hd"
              // The width the bust is painted at, not the box's: it picks the original.
              sizes="(min-width: 901px) 660px, 500px"
              priority
              className="h-full w-full"
              imageClassName={backdrop ? "object-top" : undefined}
            />
          </div>
        </div>
      );
    }
    return (
      <div className="fh__frame" data-photo-kind={isSilhouette ? "silhouette" : bodyFit === "cover-top" ? "bio" : "standing"}>
        <Image
          src={photoUrl}
          alt={altText}
          fill
          preload
          sizes="(min-width: 901px) 470px, (min-width: 420px) 400px, 100vw"
          className={cn(
            bodyFit === "cover-top" ? "object-cover object-top" : "object-contain object-bottom",
            mirror && "-scale-x-100",
          )}
          onError={handleImageError}
        />
      </div>
    );
  }

  if (variant === "hero") {
    if (!showPhoto) {
      return (
        <div className="flex h-[300px] w-full items-center justify-center sm:h-[340px] lg:h-[540px]">
          <FighterHeadshot
            name={name}
            headshotUrl={headshotUrl}
            division={division}
            size="xl"
            priority
            className="border-0 bg-transparent shadow-md ring-1 ring-border"
            imageClassName="object-cover object-top"
          />
        </div>
      );
    }

    // Tope de 400 px salvo en lg (29-sep-2026): la foto de ufc.com es vertical
    // (460×700) y, con object-cover a todo el ancho de una tablet (691 px a
    // 820), se ampliaba hasta enseñar solo la cabeza (el 46 %). A 400 px se ve
    // de la cabeza a la cintura (el 79 %), como en móvil y en escritorio. En lg
    // ya la limita su columna (minmax 300-400 px): ahí no cambia nada.
    return (
      <div className="relative mx-auto h-[420px] w-full max-w-[400px] sm:h-[480px] lg:h-[540px] lg:max-w-none">
        {/* "Suelo" sutil bajo el atleta para asentarlo, como en ufc.com */}
        <div
          aria-hidden
          className="absolute inset-x-10 bottom-1 h-8 rounded-[100%] bg-foreground/10 blur-xl"
        />
        <Image
          src={photoUrl}
          alt={altText}
          fill
          preload
          // Subimos el ancho pedido: al pasar a cover el atleta llena el marco,
          // así que un srcset mayor evita el reescalado borroso (Royce/Ken/GSP…).
          sizes="(min-width: 1024px) 440px, 90vw"
          className={cn(
            "drop-shadow-xl",
            // Mismo criterio que la variante embed: los recortes
            // athlete_bio_full_body de ufc.com (cabeza-muslo, sin pies) quedan
            // "enterrados"/pequeños con contain en la caja alta del hero; con
            // cover anclado arriba llenan el marco (recorta laterales, no la
            // cara). El resto (standing, full-body curado en local-bodies) se
            // asienta en la base con contain.
            bodyFit === "cover-top"
              ? "object-cover object-top"
              : "object-contain object-bottom",
            // F1: espejo para que la esquina mire hacia el centro.
            mirror && "-scale-x-100",
          )}
          onError={handleImageError}
        />
      </div>
    );
  }

  // Encuadre que se pinta en el cara a cara, para e2e/careo-fotos.spec.ts:
  // "standing" (de pie, asentada en la base), "bio" (recorte cabeza-muslo,
  // anclado arriba), "silhouette" y "headshot" (sin foto de cuerpo).
  const photoKind = !showPhoto
    ? "headshot"
    : isSilhouette
      ? "silhouette"
      : bodyFit === "cover-top"
        ? "bio"
        : "standing";

  // data-testid="face-off-photo" marca lo que SE VE (el <img> o el cuadrado
  // del headshot), no la caja: la caja mide lo mismo en las dos esquinas
  // aunque la foto de dentro empiece más abajo.
  return (
    <div
      data-photo-kind={photoKind}
      className={cn(
        "relative flex items-end justify-center overflow-hidden",
        className,
      )}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={photoUrl}
          src={photoUrl}
          alt={altText}
          loading={loading}
          fetchPriority={fetchPriority}
          data-testid="face-off-photo"
          data-photo-corner={corner}
          className={cn(
            "h-full",
            // Las fotos athlete_bio_full_body de ufc.com son un recorte fijo
            // cabeza-muslo (sin pies): con contain quedan "enterradas" o con
            // letterbox flotante según el ancho de columna, así que llenan la
            // caja con cover anclado arriba (recorta laterales, no la cara).
            // El resto (standing, cuerpo completo) se asienta en la base.
            // 🪤 Y LLENA SIEMPRE EL ALTO (11-oct-2026): con `max-w-full`, en
            // una columna más estrecha que la foto, se encogía y BAJABA. La de
            // Volkanovski (185×455) empezaba 80 px más abajo que la de Evloev a
            // 768. Ahora mide el alto de la caja (`shrink-0`, y `max-w-none`
            // contra el max-width: 100% que el preflight de Tailwind pone a
            // todo <img>), va centrada y el overflow-hidden de la caja recorta
            // los lados. La cabeza, que toca el borde de arriba de la foto,
            // empieza arriba en las dos esquinas; si acaso se corta una mano.
            bodyFit === "cover-top"
              ? "w-full object-cover object-top"
              : "w-auto max-w-none shrink-0 object-contain object-bottom",
            // F1: espejo para que la esquina mire hacia el centro.
            mirror && "-scale-x-100",
          )}
          onError={handleImageError}
        />
      ) : (
        // Headshot de reserva ARRIBA, no centrado: centrado, su cara empezaba
        // 54 px (móvil) a 122 px (escritorio) más abajo que la foto de cuerpo
        // de la otra esquina. El hueco queda debajo.
        <div className="flex h-full w-full items-start justify-center">
          <div data-testid="face-off-photo" data-photo-corner={corner}>
            <FighterHeadshot
              name={name}
              headshotUrl={headshotUrl}
              division={division}
              size="lg"
              className="sm:size-36 md:size-44"
              // R5: the box grows to 144 px (sm) and 176 px (md); the 1.6:1
              // face covering it is 1.6 × as wide. This picks the srcset file.
              sizes="(min-width: 768px) 282px, (min-width: 640px) 231px, 179px"
            />
          </div>
        </div>
      )}
    </div>
  );
}

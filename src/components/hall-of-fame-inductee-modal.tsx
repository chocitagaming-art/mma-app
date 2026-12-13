"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { PlateFace } from "@/components/plate-face";
import { HofPhoto, useHofPhoto } from "@/components/hof-photo";
import { ClickToPlay } from "@/components/playback/click-to-play";
import {
  WING_LABEL,
  cornerLabels,
  fightClip,
  parsePhotoFocus,
  personPhotoUrl,
  photoMode,
} from "@/lib/hall-of-fame-display";
import type { HofInductee } from "@/lib/queries/hall-of-fame";
import { buildFightVideoSearchUrl } from "@/lib/video";

// Modal del Salón para Contributor y Fight (las alas SIN ficha propia): al clicar
// una card se abre aquí, foto grande + bio, sin navegar fuera de la página. Sigue
// el patrón de VideoModal (portal a body, aria-modal, Escape, scroll-lock, foco).
// Modern/Pioneer no lo usan: siguen enlazando a la ficha del luchador.
//
// 🪤 A diferencia de VideoModal, este modal NO es un bloqueador del turnero
// (useTurnBlocker): un bloqueador rechaza también el arranque del visitante
// ("blocked") y el ▶ de «Ver combate» no haría nada. Su reproductor está DENTRO
// del turnero (ClickToPlay), así que nunca hay dos a la vez.
//
// El foco NO sale del modal (QA, 18-oct): el resto de la página queda `inert`
// mientras está abierto, y dos centinelas devuelven Tab y Mayús+Tab al otro
// extremo del panel. Antes, con Tab se llegaba a las tarjetas de detrás y Enter
// abría otra pelea encima de esta.
//
// 🪤 Escape no llega desde dentro del reproductor: un iframe de otro origen
// (youtube-nocookie.com) se queda sus teclas, y tras arrancar con Enter el foco
// está ahí a propósito (useKeyboardStartFocus). Se sale con Mayús+Tab (pasa
// por los controles de YouTube y llega al ✕). Lo prueba e2e/salon.spec.ts.

const FOCUSABLE =
  'a[href], button:not([disabled]), iframe, input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute("data-focus-sentinel"),
  );
}

export function HallOfFameInducteeModal({
  inductee,
  cutouts,
  onClose,
}: {
  inductee: HofInductee;
  cutouts: ReadonlyMap<string, boolean>;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const fight = inductee.wing === "fight";

  useEffect(() => {
    const prevFocused = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Lo de detrás, fuera de alcance (teclado y lector de pantalla). Solo lo
    // que no era ya inert, para devolverlo tal cual.
    const dialog = dialogRef.current;
    const silenced = Array.from(document.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== dialog && !el.inert,
    );
    for (const el of silenced) el.inert = true;
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      for (const el of silenced) el.inert = false;
      // Devuelve el foco a la card que abrió el modal (accesibilidad). Después
      // de quitar el inert: un elemento inert no acepta el foco.
      prevFocused?.focus?.();
    };
  }, [onClose]);

  // Los centinelas: al llegar a uno, el foco salta al otro extremo del panel.
  const wrapToEnd = () => focusables(panelRef.current).at(-1)?.focus();
  const wrapToStart = () => closeRef.current?.focus();

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="hof-dlg"
    >
      {/* Clicks inside do not close (they do not bubble to the backdrop). The
          Fight Wing sheet is wider: the 16:9 player gets 720 px instead of 464.
          Always dark (.air), like every sheet of the Retransmisión system. */}
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className={fight ? "hof-dlg__p hof-dlg__p--fight air" : "hof-dlg__p air"}
      >
        <span tabIndex={0} data-focus-sentinel onFocus={wrapToEnd} className="sr-only" />
        <button ref={closeRef} onClick={onClose} aria-label="Cerrar" className="hof-dlg__x">
          <X className="size-5" aria-hidden />
        </button>
        {fight ? (
          <FightBody inductee={inductee} titleId={titleId} />
        ) : (
          <PersonBody inductee={inductee} cutouts={cutouts} titleId={titleId} />
        )}
        <span tabIndex={0} data-focus-sentinel onFocus={wrapToStart} className="sr-only" />
      </div>
    </div>,
    document.body,
  );
}

function WingLine({ inductee }: { inductee: HofInductee }) {
  return (
    <p className="dlg__w">
      {WING_LABEL[inductee.wing]} · {inductee.inducteeYear ? `clase de ${inductee.inducteeYear}` : "Salón de la Fama"}
    </p>
  );
}

// Contributor: portrait (or the silhouette while there is no curated photo) +
// role + bio. The 16:9 ufc.com portrait is shown WHOLE here (there is room);
// on the wall it is cropped to the face.
function PersonBody({
  inductee,
  cutouts,
  titleId,
}: {
  inductee: HofInductee;
  cutouts: ReadonlyMap<string, boolean>;
  titleId: string;
}) {
  const url = personPhotoUrl(inductee);
  const photo = useHofPhoto(url, photoMode(url, cutouts));
  const wide = photo.mode === "framed" && photo.src != null && parsePhotoFocus(inductee.photoFocus) != null;
  return (
    <div className="hof-sheet">
      <div className={wide ? "hof-sheet__ph hof-sheet__ph--wide" : "hof-sheet__ph"}>
        <HofPhoto
          name={inductee.displayName}
          photo={photo}
          focus={inductee.photoFocus}
          variant="modal"
          wide={wide}
          priority
        />
      </div>
      <WingLine inductee={inductee} />
      <h2 id={titleId} className="dlg__h">
        {inductee.displayName}
      </h2>
      {inductee.subtitle ? <p className="dlg__role">{inductee.subtitle}</p> : null}
      {inductee.bio ? (
        <p className="dlg__bio">{inductee.bio}</p>
      ) : (
        <p className="dlg__bio dlg__bio--none">Biografía próximamente.</p>
      )}
    </div>
  );
}

// Fight: title + «Ver combate» (the full fight, in here) + both corners (they
// link to their profiles) + bio. Exported for salon-page.test.ts (9.7).
export function FightBody({
  inductee,
  titleId,
}: {
  inductee: HofInductee;
  titleId: string;
}) {
  const clip = fightClip(inductee);
  const event = inductee.subtitle ?? undefined;
  const labels = cornerLabels(inductee);
  return (
    <div className="hof-sheet">
      <WingLine inductee={inductee} />
      <h2 id={titleId} className="dlg__h">
        {inductee.displayName}
      </h2>
      {event ? <p className="dlg__role">{event}</p> : null}
      {clip ? (
        // OUR poster: nothing from Google (not even the thumbnail) until the
        // click. In 4 of the 11 the YouTube thumbnail would be the marathon's.
        <ClickToPlay
          videoId={clip.videoId}
          start={clip.start}
          end={clip.end}
          title={`Pelea completa: ${inductee.displayName}`}
          label={event ? `Ver combate · ${event}` : "Ver combate"}
          note="Pelea completa"
          tone="gold"
          // On a phone held sideways (740×360) a full-width 16:9 was taller
          // than the sheet and YouTube's controls fell below it: the width is
          // capped by the height the panel leaves (85vh minus title and
          // padding). ClickToPlay's 202 px minimum stays.
          className="hof-sheet__play mx-auto max-w-[calc((85vh_-_8rem)*16/9)]"
        />
      ) : null}
      <div className="hof-corners">
        <CornerLink id={inductee.cornerAId} name={inductee.cornerAName} label={labels.a} headshot={inductee.cornerAHeadshot} />
        <span className="hof-corners__vs" aria-hidden="true">
          vs
        </span>
        <CornerLink id={inductee.cornerBId} name={inductee.cornerBName} label={labels.b} headshot={inductee.cornerBHeadshot} />
      </div>
      {inductee.bio ? <p className="dlg__bio">{inductee.bio}</p> : null}
      {inductee.fightId != null || !clip ? (
        <p className="dlg__acts">
          {inductee.fightId != null ? (
            // salon-peleas (28-nov): THE fight of this row (hall_of_fame.fight_id),
            // never looked up by the pair: 7 of the 11 have a rematch.
            <Link href={`/fights/${inductee.fightId}`} className="btn btn--line">
              Ir a la pelea
              <ArrowIcon />
            </Link>
          ) : null}
          {clip ? null : (
            // No stored video (a future class): the YouTube search, in a new tab.
            <a
              href={buildFightVideoSearchUrl(inductee.cornerAName ?? "", inductee.cornerBName ?? "", event)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--line"
            >
              Buscar en YouTube
              <ArrowIcon />
            </a>
          )}
        </p>
      ) : null}
    </div>
  );
}

function CornerLink({
  id,
  name,
  label,
  headshot,
}: {
  id: number | null;
  // fighters.name (PlateFace finds the local photo by it) and what the
  // corner says (cornerLabels: the title's spelling, with its accents).
  name: string | null;
  label: string | null;
  headshot: string | null;
}) {
  const inner = (
    <>
      {/* quality="hd" (Salón HD): the 72 px face is painted 115 px wide, so a
          3x phone takes the 500 original and 1x/2x keep the stored 256. The
          plate is grey: the hall does not say who was in which corner. */}
      <PlateFace name={name ?? "?"} headshotUrl={headshot} corner="none" quality="hd" sizes="115px" className="hof-corner__ph" />
      <span className="hof-corner__n">{label ?? "—"}</span>
      {id ? <span className="hof-corner__go">Ver su ficha</span> : null}
    </>
  );
  if (!id) return <div className="hof-corner">{inner}</div>;
  return (
    <Link href={`/fighters/${id}`} className="hof-corner">
      {inner}
    </Link>
  );
}

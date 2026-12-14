"use client";

import { useState } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { metaEstelar, siluetaDelPie, type Estelar, type EstelarEsquina, type ModoPie } from "@/lib/footer-estelar";

// h-9 (owner, 3-dic-2026), redrawn as a poster on 13-dic (option C): the right
// side of the footer's «Volvemos…» band. The two busts on the slanted field of
// their corner, «VS» between them, the caption of each one under it (name, flag,
// country, place and record), «Favorito de las casas» when there are odds and
// the way to the face-off. Styles: retransmision.css §18 (.p3e).
//
// It only ever renders on the client, after footer-show.tsx has fetched
// /api/live/estelar (the footer's server HTML never contains it). Light on
// purpose: plain lazy <img> of the stored face photo (no next/image, no body
// shots); a photo that is missing or fails gives way to the silhouette.

function Esquina({ f, esquina, silueta }: { f: EstelarEsquina; esquina: "r" | "b"; silueta: string }) {
  // Remembered per URL: another fighter in the same slot starts again.
  const [fallo, setFallo] = useState<string | null>(null);
  const conFoto = f.foto != null && fallo !== f.foto;
  return (
    <Link className={`p3e__row p3e__row--${esquina}`} href={`/fighters/${f.id}`}>
      <span className={`p3e__pic${conFoto && f.fondo ? " p3e__pic--fondo" : ""}`}>
        <span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={conFoto ? (f.foto as string) : silueta}
            alt=""
            width={330}
            height={206}
            loading="lazy"
            decoding="async"
            onError={() => setFallo(f.foto)}
          />
        </span>
      </span>
      <span className="p3e__cap">
        <span className="p3e__n">{f.nombre}</span>
        <small>
          {f.bandera ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="p3e__flag" src={`https://flagcdn.com/${f.bandera}.svg`} alt="" width={20} height={15} fetchPriority="low" decoding="async" />
          ) : null}
          {[f.pais, f.puesto].filter(Boolean).join(" · ")}
        </small>
        <span className="p3e__rec">
          {f.record} <i>récord</i>
        </span>
      </span>
    </Link>
  );
}

export function FooterEstelar({
  estelar,
  modo,
  aqui = null,
}: {
  estelar: Estelar;
  modo: ModoPie;
  /** The page's path: on the fight's own page the poster does not link to it (com-2). */
  aqui?: string | null;
}) {
  const fightHref = `/fights/${estelar.fightId}`;
  const meta = metaEstelar(estelar);
  const directo = modo === "directo";
  const silueta = siluetaDelPie(estelar.division);
  return (
    <aside
      className="p3e"
      aria-label={directo ? "Combate estelar de la velada en directo" : "Combate estelar de la próxima velada"}
    >
      <div className="p3e__top">
        {directo ? (
          <span className="plate plate--tally">
            <span className="dot p3e__dot" aria-hidden="true" />
            En directo
          </span>
        ) : (
          <span className="plate">Estelar</span>
        )}
        {directo || meta ? <span className="lbl">{directo ? ["Cierra la noche", meta].filter(Boolean).join(" · ") : meta}</span> : null}
      </div>
      <div className="p3e__duo">
        <Esquina f={estelar.roja} esquina="r" silueta={silueta} />
        <span className="p3e__vs">
          <span aria-hidden="true">VS</span>
          <span className="sr">contra</span>
        </span>
        <Esquina f={estelar.azul} esquina="b" silueta={silueta} />
      </div>
      {estelar.casas ? (
        <div className="p3e__odds">
          <div className="p3e__odds-top">
            <span className="lbl">Favorito de las casas</span>
            <span className="p3e__pct" aria-hidden="true">
              <b>{estelar.casas.roja} %</b> <span className="lbl">·</span> <b>{estelar.casas.azul} %</b>
            </span>
          </div>
          <div
            className="p3e__bar"
            role="img"
            aria-label={`Las casas de apuestas dan a ${estelar.roja.nombre} un ${estelar.casas.roja} % y a ${estelar.azul.nombre} un ${estelar.casas.azul} %`}
          >
            <i className="p3e__bar-r" style={{ width: `${estelar.casas.roja}%` }} />
            <i className="p3e__bar-b" style={{ width: `${estelar.casas.azul}%` }} />
          </div>
        </div>
      ) : null}
      {aqui === fightHref ? null : (
        <div className="p3e__foot">
          <Link className="go" href={fightHref}>
            {directo ? "Ver el cara a cara" : "Analizar el cara a cara"}
            <ArrowIcon />
          </Link>
        </div>
      )}
    </aside>
  );
}

/** The space the caption will take, while /api/live/estelar answers: nothing jumps when it comes. */
export function FooterEstelarHueco() {
  return <div className="p3e p3e--hueco" aria-hidden="true" />;
}

"use client";

import { useState } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { metaEstelar, type Estelar, type EstelarEsquina, type ModoPie } from "@/lib/footer-estelar";

// h-9 (owner, 3-dic-2026; maqueta-h9, option A «Rótulo de tele»): the right
// side of the footer's «Volvemos…» band. Two rows like a broadcast caption
// (small face, name, flag, country, place and record), «contra» between them,
// a stripe of each corner's colour, «Favorito de las casas» when there are
// odds and the way to the face-off. Styles: retransmision.css §18 (.p3e).
//
// It only ever renders on the client, after footer-show.tsx has fetched
// /api/live/estelar (the footer's server HTML never contains it). Light on
// purpose: plain lazy <img> of the stored face photo (no next/image, no body
// shots), and a corner whose photo is missing or fails is drawn in letters
// only (option C), never as a broken box.

function Fila({ f, esquina }: { f: EstelarEsquina; esquina: "r" | "b" }) {
  // Remembered per URL: another fighter in the same slot starts again.
  const [fallo, setFallo] = useState<string | null>(null);
  const conFoto = f.foto != null && fallo !== f.foto;
  const sub = (
    <small>
      {f.bandera ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="p3e__flag" src={`https://flagcdn.com/${f.bandera}.svg`} alt="" width={20} height={15} fetchPriority="low" decoding="async" />
      ) : null}
      {[conFoto ? null : f.nombre.slice(0, f.nombre.length - f.apellido.length).trim() || null, f.pais, f.puesto]
        .filter(Boolean)
        .join(" · ")}
    </small>
  );
  return (
    <Link
      className={`p3e__row p3e__row--${esquina}${conFoto ? "" : " p3e__row--letras"}`}
      href={`/fighters/${f.id}`}
    >
      {conFoto ? (
        <span className="p3e__face">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={f.foto as string}
            alt=""
            width={76}
            height={88}
            loading="lazy"
            decoding="async"
            onError={() => setFallo(f.foto)}
          />
        </span>
      ) : null}
      <span className="p3e__n">
        {conFoto ? f.nombre : f.apellido}
        {sub}
      </span>
      <span className="p3e__rec">
        {f.record}
        <small>récord</small>
      </span>
    </Link>
  );
}

export function FooterEstelar({ estelar, modo }: { estelar: Estelar; modo: ModoPie }) {
  const meta = metaEstelar(estelar);
  const directo = modo === "directo";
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
      <Fila f={estelar.roja} esquina="r" />
      <span className="p3e__vs">contra</span>
      <Fila f={estelar.azul} esquina="b" />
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
      <div className="p3e__foot">
        <Link className="go" href={`/fights/${estelar.fightId}`}>
          {directo ? "Ver el cara a cara" : "Analizar el cara a cara"}
          <ArrowIcon />
        </Link>
      </div>
    </aside>
  );
}

/** The space the caption will take, while /api/live/estelar answers: nothing jumps when it comes. */
export function FooterEstelarHueco() {
  return <div className="p3e p3e--hueco" aria-hidden="true" />;
}

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { FocoCifra } from "@/components/fighter/foco-cifra";

import "./como-predecimos.css";
import {
  Comparaciones,
  DiezCombates,
  DosOpiniones,
  EscalaBrier,
  Leyenda,
  QueCuenta,
  QueEntra,
  ReglaConfianza,
  Sello,
  TresMontones,
} from "./dibujos";
import { OpenOnHash } from "./open-on-hash";
import { rico } from "./rico";
import { CURIOSOS_ID, TEXTO, type Seccion } from "./texto";

// [p-5] «Cómo predecimos», published on 14-dic-2026 with the owner's option B
// «con dibujos» (docs/ARCHIVO/planes/como-predecimos-2026-12-14/): one small
// drawing per idea, the «banda foco» of the fighter page to open each section,
// and the technical part only inside «Para los curiosos». Reached from the
// footer and from the link next to every forecast of the model
// (components/como-calculamos.tsx), never from the top menu. The words live in
// texto.ts, with the sources of every claim: change them there.

export const metadata: Metadata = {
  title: "Cómo predecimos los combates de la UFC",
  description: TEXTO.entradilla.replaceAll("**", ""),
  alternates: { canonical: "/como-predecimos" },
};

const H1_ID = "cp-h1";

// Each section's drawing, in the order of TEXTO.secciones; null = none.
const DIBUJOS: (ReactNode | null)[] = [
  <DiezCombates key="1" />,
  <Comparaciones key="2" />,
  null,
  <QueEntra key="4" />,
  <ReglaConfianza key="5" />,
  <Sello key="6" />,
  <QueCuenta key="7" />,
  <DosOpiniones key="8" />,
];

function IrACuriosos({ children }: { children: string }) {
  return (
    <a className="cp-ir" href={`#${CURIOSOS_ID}`}>
      {children}{"\u00a0"}
      <span aria-hidden="true">↓</span>
    </a>
  );
}

function Bloque({ seccion, numero }: { seccion: Seccion; numero: number }) {
  const id = `punto-${numero}`;
  const dibujo = DIBUJOS[numero - 1];
  const hayTexto = seccion.parrafos.length > 0;
  return (
    <section
      id={id}
      className={numero % 2 === 0 ? "band band--2 cp-sec" : "band cp-sec"}
      aria-labelledby={`${id}-h`}
    >
      <div className="wrap">
        <header className="cp-sec__c">
          <span className="cp-sec__n" aria-hidden="true">
            {numero}
          </span>
          <h2 className="cp-sec__h" id={`${id}-h`}>
            {seccion.titulo}
          </h2>
        </header>
        <FocoCifra
          tone="key"
          figure={rico(seccion.foco.cifra)}
          title={
            <>
              {seccion.foco.titulo}
              <small>{rico(seccion.foco.sub)}</small>
            </>
          }
        />
        {hayTexto ? (
          <div className={numero % 2 === 0 ? "cp-fila cp-fila--rev" : "cp-fila"}>
            {dibujo}
            <div className="prose cp-txt">
              {seccion.parrafos.map((p) => (
                <p key={p}>{rico(p)}</p>
              ))}
              {seccion.lista ? (
                <ul>
                  {seccion.lista.map((item) => (
                    <li key={item}>{rico(item)}</li>
                  ))}
                  {numero === 7 ? (
                    <li>
                      {rico(TEXTO.brierMas.texto)} <IrACuriosos>{TEXTO.brierMas.enlace}</IrACuriosos>
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          </div>
        ) : (
          dibujo
        )}
        {numero === 3 ? (
          <p className="cp-solo">
            <IrACuriosos>{TEXTO.aprendeMas}</IrACuriosos>
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default function ComoPredecimosPage() {
  return (
    <div className="cp">
      <JaulaBand className="ph" labelledBy={H1_ID}>
        <h1 className="ph__h" id={H1_ID}>
          {TEXTO.titulo}
        </h1>
        <p className="ph__p">{rico(TEXTO.entradilla)}</p>
        <nav aria-label="Contenido">
          <ol className="cp-idx">
            {TEXTO.secciones.map((s, i) => (
              <li key={s.titulo}>
                <a href={`#punto-${i + 1}`}>
                  <i aria-hidden="true">{i + 1}</i>
                  {s.titulo}
                </a>
              </li>
            ))}
            <li>
              <a href={`#${CURIOSOS_ID}`}>
                <i aria-hidden="true">+</i>
                Para los curiosos
              </a>
            </li>
          </ol>
        </nav>
        <p className="cp-leys">
          <Leyenda tono="modelo">El modelo</Leyenda>
          <Leyenda tono="casas">Las casas</Leyenda>
          <Leyenda tono="resto">Lo demás</Leyenda>
        </p>
      </JaulaBand>

      {TEXTO.secciones.map((s, i) => (
        <Bloque key={s.titulo} seccion={s} numero={i + 1} />
      ))}

      <section className="band cp-fin" aria-label="Para los curiosos">
        <div className="wrap">
          {/* suppressHydrationWarning: arriving with the hash, the browser may
              have opened it before React takes over. */}
          <details className="cp-cur" suppressHydrationWarning>
            <summary>
              <span className="cp-cur__w">
                <h2 className="cp-cur__t">{TEXTO.curiosos.titulo}</h2>
                <span className="cp-cur__s">{TEXTO.curiosos.sub}</span>
              </span>
              <span className="cp-cur__i" aria-hidden="true" />
            </summary>
            <div className="cp-cur__in" id={CURIOSOS_ID}>
              <div>
                <h3 className="cp-card__t">Tres montones de combates</h3>
                <p className="cp-k">Árboles de decisión (XGBoost) · cada bloque a su tamaño</p>
                <TresMontones />
                {TEXTO.curiosos.modelo.map((p) => (
                  <p key={p}>{rico(p)}</p>
                ))}
              </div>
              <div>
                <h3 className="cp-card__t">Qué es el Brier</h3>
                <p>{rico(TEXTO.curiosos.brier)}</p>
                <EscalaBrier />
              </div>
            </div>
          </details>
          <p className="cp-hecho">{TEXTO.hechoCon}</p>
        </div>
      </section>
      <OpenOnHash id={CURIOSOS_ID} />
    </div>
  );
}

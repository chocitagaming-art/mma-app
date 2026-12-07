import type { Metadata } from "next";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Plate } from "@/components/broadcast/plate";

import { TEXTO } from "./texto";

// [p-5] «Cómo predecimos»: the DRAFT the owner reads before publishing it.
// Until he approves it: noindex, not in the menu, not in the sitemap; only
// «Pronósticos de la velada» links here. The words live in texto.ts (with the
// sources of every claim): change them there. Same pieces as the legal pages
// (the cage head, the reading band, .prose and .sec of retransmision.css).

export const metadata: Metadata = {
  title: "Cómo predecimos",
  description: TEXTO.entradilla,
  alternates: { canonical: "/como-predecimos" },
  robots: { index: false, follow: false },
};

const H1_ID = "cp-h1";

export default function ComoPredecimosPage() {
  return (
    <>
      <JaulaBand className="ph" labelledBy={H1_ID}>
        <h1 className="ph__h" id={H1_ID}>
          {TEXTO.titulo}
        </h1>
        <p className="ph__p">{TEXTO.entradilla}</p>
        {TEXTO.borrador ? (
          <p className="ph__meta">
            <Plate variant="line">Borrador · pendiente de revisión</Plate>
          </p>
        ) : null}
      </JaulaBand>
      <section className="band lg" aria-label={`Texto completo: ${TEXTO.titulo}`}>
        <div className="wrap">
          <div className="prose">
            {TEXTO.secciones.map((s, i) => (
              <section key={s.titulo} className="sec" id={`punto-${i + 1}`} aria-labelledby={`punto-${i + 1}-h`}>
                <h2 className="sec__h" id={`punto-${i + 1}-h`}>
                  <span className="sec__n">{i + 1}</span>
                  {s.titulo}
                </h2>
                {s.parrafos.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                {s.lista ? (
                  <ul>
                    {s.lista.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

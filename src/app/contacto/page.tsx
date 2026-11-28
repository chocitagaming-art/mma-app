import type { Metadata } from "next";
import Link from "next/link";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ContactoForm } from "@/components/contacto-form";

export const metadata: Metadata = {
  title: "Contacto",
  description:
    "Escribe a MMA STATUS: correcciones de datos, ideas, errores o cualquier otra cosa.",
  alternates: { canonical: "/contacto" },
};

// Retransmisión design (s22, final/contacto.html): the title over the cage, the
// form on a plate as the protagonist and what to know before writing beside it.
const H1_ID = "contacto-h1";

export default function ContactoPage() {
  return (
    <>
      <JaulaBand className="ph" labelledBy={H1_ID}>
        <h1 className="ph__h" id={H1_ID}>
          Contacto
        </h1>
        <p className="ph__p">
          Esto lo lleva <strong>una persona, no una empresa</strong>. Escribe para lo
          que quieras: un dato que está mal, una sección que echas de menos, algo que
          se ve raro en tu móvil, o si eres titular de una imagen y quieres que se
          retire.
        </p>
      </JaulaBand>

      <section className="band ct" aria-label="Formulario de contacto">
        <div className="wrap ct__g">
          <div className="ct__main">
            <ContactoForm />
          </div>

          <aside className="side" aria-label="Antes de escribir">
            <section>
              <h2>Si vienes por un dato mal</h2>
              <p>
                Ayuda mucho que pegues el enlace de la página donde lo has visto. Los
                resultados, récords y carteleras se recogen automáticamente de fuentes
                públicas, así que un fallo suele venir de origen y se arregla antes si
                se sabe dónde mirar.
              </p>
            </section>
            <section>
              <h2>Qué se guarda</h2>
              <p>
                Tu correo y tu mensaje, y el nombre si lo pones. No se guarda tu IP ni
                se usa nada de esto para otra cosa. Está contado entero en la{" "}
                <Link href="/privacidad">política de privacidad</Link>.
              </p>
            </section>
            <section>
              <h2>Un aviso honesto</h2>
              <p>
                No hay horario de atención ni compromiso de respuesta. Se lee todo, pero
                contestar puede tardar. Si es urgente y tiene que ver con seguridad,
                dilo al principio del mensaje.
              </p>
            </section>
          </aside>
        </div>
      </section>
    </>
  );
}

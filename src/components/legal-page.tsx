import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import Link from "next/link";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Plate } from "@/components/broadcast/plate";
import { LegalIndex, type LegalPoint } from "@/components/legal-index";

// One design for /aviso-legal, /privacidad and /creditos (Remodelación s22,
// final/legal.html): the title over the cage with the three texts as tabs, the
// reading band, and the shared ending. The three URLs stay separate: the
// footer links them and Google indexes them (funciones.md 15.6).
//
// Contact = the /contacto form AND the mailbox (c3). On 28-nov-2026 the
// mailbox bounced (the domain had no MX record) and only the form was left;
// since 9-dic (c8) it forwards for real (ImprovMX), and the LSSI asks for an
// e-mail in the legal notice, so from 10-dic it is back next to the form. The
// address is written HERE and only here: the other texts import it
// (src/lib/legal-pages.test.ts guards it).
export const CONTACTO_EMAIL = "contacto@mmastatus.app";
export const CONTACTO_MAILTO = `mailto:${CONTACTO_EMAIL}`;

export type LegalDoc = "aviso" | "privacidad" | "creditos";

const DOCS: { doc: LegalDoc; href: string; label: string; short: string; also: string }[] = [
  { doc: "aviso", href: "/aviso-legal", label: "Aviso legal", short: "Aviso legal", also: "el aviso legal" },
  { doc: "privacidad", href: "/privacidad", label: "Privacidad", short: "Privacidad", also: "la política de privacidad" },
  { doc: "creditos", href: "/creditos", label: "Créditos de imágenes", short: "Créditos", also: "los créditos de imágenes" },
];

const H1_ID = "legal-h1";

export function LegalShell({
  doc,
  titulo,
  entradilla,
  meta,
  children,
}: {
  doc: LegalDoc;
  titulo: string;
  entradilla: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
}) {
  const others = DOCS.filter((d) => d.doc !== doc);
  return (
    <>
      <JaulaBand className="ph lg-ph" labelledBy={H1_ID}>
        <h1 className="ph__h" id={H1_ID}>
          {titulo}
        </h1>
        <p className="ph__p">{entradilla}</p>
        {meta ? <p className="ph__meta">{meta}</p> : null}
        <nav className="dtabs" aria-label="Textos legales">
          {DOCS.map((d) => (
            <Link key={d.doc} href={d.href} aria-current={d.doc === doc ? "page" : undefined}>
              {d.short}
              {/* the leading space as a no-break one: a flex item would drop a plain one */}
              {d.short !== d.label ? (
                <span className="opt">&nbsp;{d.label.slice(d.short.length + 1)}</span>
              ) : null}
            </Link>
          ))}
        </nav>
      </JaulaBand>

      {children}

      <section className="band band--2 band--tight lg-end" aria-label="Dudas y otros textos legales">
        <div className="wrap lg-end__in">
          <p className="lg-end__q">¿Dudas sobre este texto?</p>
          {/* Two links, not one: the form keeps its exact name, and the
              address is its own button (an inline link would not reach 32 px). */}
          <div className="lg-end__a">
            <BroadcastLink href="/contacto" variant="line">
              Escríbenos por el formulario de contacto
            </BroadcastLink>
            <BroadcastLink href={CONTACTO_MAILTO} variant="line">
              o al correo <span className="lg-end__mail">{CONTACTO_EMAIL}</span>
            </BroadcastLink>
          </div>
          <p className="lg-end__x">
            Ver también
            {others.map((d) => (
              <Link key={d.doc} className="go" href={d.href}>
                {d.also}
              </Link>
            ))}
          </p>
        </div>
      </section>
    </>
  );
}

type LegalSectionProps = { numero: number; titulo: string; children: ReactNode };

// A numbered text: in a legal document people quote «el punto 4», not «the
// paragraph that starts with…». The index is built from the sections
// themselves, so it never goes stale.
export function LegalPage({
  doc,
  titulo,
  entradilla,
  actualizado,
  children,
}: {
  doc: Exclude<LegalDoc, "creditos">;
  titulo: string;
  entradilla: ReactNode;
  actualizado: string;
  children: ReactNode;
}) {
  const points: LegalPoint[] = Children.toArray(children)
    .filter((child) => isValidElement<LegalSectionProps>(child) && child.type === LegalSection)
    .map((child) => {
      const { numero, titulo: t } = (child as ReactElement<LegalSectionProps>).props;
      return { numero, titulo: t };
    });
  const label = doc === "aviso" ? "Índice del aviso legal" : "Índice de la política de privacidad";

  return (
    <LegalShell
      doc={doc}
      titulo={titulo}
      entradilla={entradilla}
      meta={
        <>
          <Plate variant="line">Última actualización: {actualizado}</Plate>
          <Plate variant="line">{points.length} puntos</Plate>
        </>
      }
    >
      <section className="band lg" aria-label={`Texto completo: ${titulo}`}>
        <div className="wrap lg__g">
          <LegalIndex points={points} label={label} />
          <div className="prose">{children}</div>
        </div>
      </section>
    </LegalShell>
  );
}

export function LegalSection({ numero, titulo, children }: LegalSectionProps) {
  return (
    <section className="sec" id={`punto-${numero}`} aria-labelledby={`punto-${numero}-h`}>
      <h2 className="sec__h" id={`punto-${numero}-h`}>
        <span className="sec__n">{numero}</span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

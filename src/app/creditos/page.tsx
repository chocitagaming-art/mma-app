import type { Metadata } from "next";
import Link from "next/link";

import { Titular } from "@/components/broadcast/titular";
import { LegalShell } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Créditos de imágenes",
  description:
    "Autores y licencias de las fotografías de Wikimedia Commons usadas en MMA STATUS.",
  alternates: { canonical: "/creditos" },
};

type Credit = {
  subject: string;
  author: string;
  license: string;
  licenseUrl?: string;
  fileUrl: string;
  // The copy hosted in /public (the same file the Salón shows, lib/local-headshots.ts).
  photo: string;
};

// Fotografías de personas alojadas por la app cuyo origen es Wikimedia Commons,
// con licencia verificada en su página File:. Se listan aquí para cumplir la
// atribución que exigen las licencias Creative Commons (autor + licencia + fuente).
// Las de dominio público no la exigen legalmente; se citan por cortesía.
const CREDITS: Credit[] = [
  {
    subject: "Pat Miletich",
    photo: "/fighters/pat-miletich.webp",
    author: "Gage Skidmore",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:Pat_Miletich_by_Gage_Skidmore_Cropped.jpg",
  },
  {
    subject: "Bas Rutten",
    photo: "/fighters/bas-rutten.webp",
    author: "Michael Dunn",
    license: "CC BY 2.5",
    licenseUrl: "https://creativecommons.org/licenses/by/2.5/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:Bas_Rutten.jpg",
  },
  {
    subject: "Kazushi Sakuraba",
    photo: "/fighters/kazushi-sakuraba.webp",
    author: "Yuzunet",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:20230122saku1.jpg",
  },
  {
    subject: "Kevin Randleman",
    photo: "/fighters/kevin-randleman.webp",
    author: "Larry Burton",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:Kevin_Randleman.jpg",
  },
  {
    subject: "Jens Pulver",
    photo: "/fighters/jens-pulver.webp",
    author: "Kwallsk1 (edición de Jdcollins13)",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    fileUrl:
      "https://commons.wikimedia.org/wiki/File:Jens_Pulver_at_UFC_-_Neer_vs_Diaz_2013-12-03_22-51.jpg",
  },
  {
    subject: "Mark Kerr",
    photo: "/fighters/mark-kerr.webp",
    author: "Harald Krichel",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:Mark_Kerr-1593.jpg",
  },
  {
    subject: "Chael Sonnen",
    photo: "/fighters/chael-sonnen.webp",
    author: "K.O. Artist Sports",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    fileUrl: "https://commons.wikimedia.org/wiki/File:Chael_Sonnen.jpg",
  },
  {
    subject: "Frank Trigg",
    photo: "/fighters/frank-trigg.webp",
    author: "MC511",
    license: "Dominio público",
    fileUrl: "https://commons.wikimedia.org/wiki/File:FrankTrigg.jpg",
  },
  // Art Davie y Charles «Mask» Lewis se quitaron el 18-oct-2026: el Salón les
  // pone, como al resto de la Contribuidora, el retrato oficial de ufc.com
  // (enlazado desde hall_of_fame.photo_url, no alojado aquí).
];

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

// How many photos carry each family of licence, for the summary column.
function licenceFamilies(credits: Credit[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const c of credits) {
    const family = c.license.replace(/\s+\d+(\.\d+)?$/, "");
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export default function CreditosPage() {
  return (
    <LegalShell
      doc="creditos"
      titulo="Créditos de imágenes"
      entradilla={
        <>
          Algunas fotografías de personas de esta web (retratos del Salón de la Fama y
          de ciertas fichas) proceden de{" "}
          <a href="https://commons.wikimedia.org/" {...EXTERNAL}>
            Wikimedia Commons
          </a>{" "}
          y se utilizan bajo sus respectivas licencias. Agradecemos a sus autores.
          Las imágenes en dominio público se citan por cortesía. El resto del
          contenido gráfico es de MMA STATUS o de sus respectivos titulares.
        </>
      }
    >
      <section className="band lg" aria-label="Las fotos, con su autor y su licencia">
        <div className="wrap lg__g">
          <aside className="cr-sum" aria-label="Resumen de licencias">
            <Titular secondary>
              <b>{CREDITS.length}</b> fotos, con su autor y su licencia
            </Titular>
            <dl className="cr-sum__l">
              {licenceFamilies(CREDITS).map(([family, count]) => (
                <div key={family}>
                  <dt>{family}</dt>
                  <dd className="num num-m">{count}</dd>
                </div>
              ))}
            </dl>
          </aside>
          <div>
            <ol className="cred">
              {CREDITS.map((c) => (
                <li key={c.subject}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a 72 px thumbnail of a file in /public */}
                  <img src={c.photo} alt="" width={72} height={90} loading="lazy" decoding="async" />
                  <div>
                    <p className="cred__n">{c.subject}</p>
                    <p className="cred__a">Foto: {c.author}</p>
                    <p className="cred__l">
                      {c.licenseUrl ? (
                        <a href={c.licenseUrl} {...EXTERNAL}>
                          {c.license}
                        </a>
                      ) : (
                        <span className="cred__pd">{c.license}</span>
                      )}
                      <a href={c.fileUrl} {...EXTERNAL}>
                        Ver en Commons
                        <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
                          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                        </svg>
                        <span className="sr">(se abre en otra pestaña)</span>
                      </a>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="cr__nota">
              Las licencias Creative Commons permiten el uso de estas imágenes citando a
              su autor y enlazando la licencia; las versiones «ShareAlike» (BY-SA)
              obligan a compartir las obras derivadas bajo la misma licencia. Si eres el
              titular de una imagen y detectas un error de atribución,{" "}
              <Link href="/contacto">escríbenos</Link> y lo corregimos.
            </p>
          </div>
        </div>
      </section>
    </LegalShell>
  );
}

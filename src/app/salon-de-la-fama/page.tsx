import type { Metadata } from "next";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { HallOfFameTabs } from "@/components/hall-of-fame-tabs";
import { latestClass, parseWing } from "@/lib/hall-of-fame-display";
import { getHallOfFame, type HofInductee } from "@/lib/queries/hall-of-fame";

import "./salon.css";

export const metadata: Metadata = {
  title: "Salón de la Fama de la UFC: las leyendas",
  description:
    "Quién está en el UFC Hall of Fame: las leyendas del octágono con su año de ingreso, por alas (Moderna, Pionera, Contribuidora y de Combate).",
  alternates: { canonical: "/salon-de-la-fama" },
};

// Retransmisión design (s22, final/salon-de-la-fama.html): the one quiet page of
// the site. The homage is the shared list header (.lh) over the cage: the h1 in
// the minor heading with its line of data, and a headline written from the
// newest class.

const SMALL = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];

/** «un luchador», «una pelea», «tres luchadores», «12 peleas». */
function count(n: number, one: string, many: string, feminine = false): string {
  const word = n === 1 ? (feminine ? "una" : "un") : n <= 10 ? SMALL[n] : String(n);
  return `${word} ${n === 1 ? one : many}`;
}

/** What the newest class is made of: «tres luchadores, un contribuidor y una pelea». */
function classMakeup(items: HofInductee[]): string {
  const fighters = items.filter((i) => i.wing === "modern" || i.wing === "pioneer").length;
  const contributors = items.filter((i) => i.wing === "contributor").length;
  const fights = items.filter((i) => i.wing === "fight").length;
  const parts = [
    fighters ? count(fighters, "luchador", "luchadores") : null,
    contributors ? count(contributors, "contribuidor", "contribuidores") : null,
    fights ? count(fights, "pelea", "peleas", true) : null,
  ].filter((p): p is string => p != null);
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
}

const H1 = "Salón de la Fama";

// d-10 (1-dic-2026): the server reads ?wing= and paints the page ONCE, with the
// right tab. Before, the tabs read it on the client (useSearchParams) inside a
// <Suspense> whose fallback was a provisional copy of this header: the HTML
// carried two h1 and the tab arrived 75-480 ms later. The page is dynamic
// anyway (the layout reads headers()), so the old `revalidate = 86400` did
// nothing and is gone; the data keeps its own cache (getHallOfFame).
export default async function SalonDeLaFamaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [data, search] = await Promise.all([getHallOfFame(), searchParams]);
  const { active } = parseWing(search.wing);
  const all = [...data.modern, ...data.pioneer, ...data.contributor, ...data.fight];
  const total = all.length;

  if (total === 0) {
    return (
      <JaulaBand className="lh hof" labelledBy="h1">
        <Rotulo as="h1" id="h1" title={H1} meta="Cuatro alas" />
        <Titular className="lh__t" lede="Vuelve pronto: en cuanto los datos estén listos, aparecerán aquí.">
          El Salón de la Fama aún no está disponible
        </Titular>
      </JaulaBand>
    );
  }

  const years = all.map((i) => i.inducteeYear).filter((y): y is number => y != null);
  const first = years.length ? Math.min(...years) : null;
  const latest = latestClass(data);
  const header = (
    <>
      <Rotulo
        as="h1"
        id="h1"
        title={H1}
        meta={
          <>
            <b>{total}</b> leyendas · cuatro alas{first ? ` · desde ${first}` : ""}
          </>
        }
      />
      <Titular
        className="lh__t"
        lede="La UFC elige cada año a quién entra. Aquí están todos, de la promoción más nueva a la primera: luchadores, peleas y quienes hicieron la UFC sin pelear en ella."
      >
        {latest ? (
          <>
            La clase de {latest.year} suma <b>{latest.items.length}</b>{" "}
            {latest.items.length === 1 ? "entrada" : "entradas"}: {classMakeup(latest.items)}
          </>
        ) : (
          <>
            <b>{total}</b> leyendas del octágono
          </>
        )}
      </Titular>
    </>
  );

  return <HallOfFameTabs data={data} header={header} initialWing={active} />;
}

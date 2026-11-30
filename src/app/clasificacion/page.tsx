import type { Metadata } from "next";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ListHeader } from "@/components/broadcast/list-header";
import { Rotulo } from "@/components/broadcast/rotulo";
import { HeadlineSegs, Titular } from "@/components/broadcast/titular";
import { RankingDivisionCard } from "@/components/ranking-division-card";
import { RankingJumpBar } from "@/components/ranking-jump-bar";
import { formatDate } from "@/lib/format";
import { getRankings } from "@/lib/queries/rankings";
import {
  championsById,
  movementHeadline,
  poundForPoundHeadline,
  rankedDivisionById,
  unbeatenHeadline,
  type RankingHeadline,
} from "@/lib/ranking-headlines";
import { divisionGroup, divisionJump } from "@/lib/ranking-jumps";
import type { DivisionRanking } from "@/lib/types";

import "./clasificacion.css";

// Los rankings oficiales se actualizan por snapshots (cadencia diaria/semanal),
// no en vivo. ISR: servir estático y revalidar cada hora en vez de consultar la BD
// en cada request (#33).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Clasificación",
  description: "Rankings oficiales de UFC: libra por libra y clasificación por cada división.",
  alternates: { canonical: "/clasificacion" },
};

function Headline({ headline, secondary = false }: { headline: RankingHeadline; secondary?: boolean }) {
  return (
    <Titular secondary={secondary} lede={headline.lede ? <HeadlineSegs segs={headline.lede} /> : undefined}>
      <HeadlineSegs segs={headline.segs} />
    </Titular>
  );
}

// One grid cell per division: the jump bar's target is the cell, which never
// moves, and the card inside rises in (.ranking-jump-target in globals.css).
// 🪤 ranking-rise: the entrance fills `backwards`, not the global `both`. The
// end state is the element's own, so it looks the same, but an animation still
// filling forwards kept WebKit from painting a 32×32 px tile at each card's
// corner around the champion's drop-shadow (globals.css).
function DivisionCell({
  division,
  index,
  title,
  champions,
  rankedDivisions,
}: {
  division: DivisionRanking;
  index: number;
  title?: string;
  champions?: Map<number, DivisionRanking>;
  rankedDivisions?: Map<number, DivisionRanking>;
}) {
  return (
    <div id={divisionJump(division.division, division.label).anchor} className="ranking-jump-target">
      <div className="animate-rise ranking-rise" style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}>
        <RankingDivisionCard
          division={division}
          title={title}
          champions={champions}
          rankedDivisions={rankedDivisions}
        />
      </div>
    </div>
  );
}

function WeightClassGroup({
  id,
  title,
  divisions,
  female,
}: {
  id: string;
  title: string;
  divisions: DivisionRanking[];
  female: boolean;
}) {
  if (divisions.length === 0) return null;
  const headline = unbeatenHeadline(divisions, female);
  const n = divisions.length;
  return (
    <div className="cl-group" role="group" aria-labelledby={id}>
      <Rotulo
        id={id}
        title={title}
        meta={`${n} ${n === 1 ? "división" : "divisiones"} · ${female ? "campeona" : "campeón"} y top 15`}
      />
      {headline ? <Headline headline={headline} secondary /> : null}
      <div className="dvg">
        {divisions.map((division, i) => (
          <DivisionCell key={division.division} division={division} index={i} />
        ))}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="legend" aria-label="Cómo leer los movimientos">
      <li>
        <span className="mv mv--up" aria-hidden="true">
          <svg className="ico" viewBox="0 0 24 24">
            <path d="M12 5.5 20 18.5H4z" fill="currentColor" />
          </svg>
          2
        </span>
        Sube puestos
      </li>
      <li>
        <span className="mv mv--down" aria-hidden="true">
          <svg className="ico" viewBox="0 0 24 24">
            <path d="M12 18.5 20 5.5H4z" />
          </svg>
          1
        </span>
        Baja puestos
      </li>
      <li>
        <span className="mv mv--new" aria-hidden="true">
          <span className="plate plate--line">Nuevo</span>
        </span>
        Entra en el top 15
      </li>
      <li>
        <span className="mv mv--eq" aria-hidden="true">
          <i />
        </span>
        Sin cambios
      </li>
      <li>Respecto a la clasificación anterior</li>
    </ul>
  );
}

export default async function ClasificacionPage() {
  const { snapshotDate, divisions } = await getRankings();

  const meta = snapshotDate ? (
    <>
      Rankings oficiales de la UFC · actualizados el <b>{formatDate(snapshotDate)}</b>
    </>
  ) : (
    "Rankings oficiales de la UFC"
  );

  if (divisions.length === 0) {
    return (
      <div className="clasif no-watermark">
        <ListHeader
          title="Clasificación"
          meta={meta}
          headline="Clasificación no disponible todavía"
          lede="Estamos recopilando los rankings oficiales de la UFC (libra por libra y por división). Vuelve pronto: en cuanto los datos estén listos, aparecerán aquí."
        />
      </div>
    );
  }

  const p4p = divisions.filter((d) => divisionGroup(d.division) === "p4p");
  const men = divisions.filter((d) => divisionGroup(d.division) === "men");
  const women = divisions.filter((d) => divisionGroup(d.division) === "women");
  // The bar lists the cards in the order the page shows them.
  const jumps = [...p4p, ...men, ...women].map((d) => divisionJump(d.division, d.label));
  const champions = championsById(divisions);
  const rankedDivisions = rankedDivisionById(divisions);
  const movement = movementHeadline(divisions);
  const menP4p = p4p.find((d) => d.division.startsWith("mens_"));
  const womenP4p = p4p.find((d) => d.division.startsWith("womens_"));
  const p4pHeadline = poundForPoundHeadline(menP4p, womenP4p, champions);

  return (
    // .clasif: the root every rule of clasificacion.css hangs from (it stays
    // loaded after a client-side navigation; see its header). .no-watermark: the
    // avatar watermark (globals.css) is covered by the bands on every pixel here
    // (0 pixels differ, 30-nov), so it is not downloaded for nothing.
    <div className="clasif no-watermark">
      <ListHeader
        title="Clasificación"
        meta={meta}
        headline={
          movement ? <HeadlineSegs segs={movement.segs} /> : "Libra por libra y por división"
        }
        lede={movement?.lede ? <HeadlineSegs segs={movement.lede} /> : undefined}
      />

      <RankingJumpBar jumps={jumps} />

      {p4p.length > 0 ? (
        <JaulaBand className="p4pband" labelledBy="p4p-t">
          <Rotulo id="p4p-t" title="Libra por libra" meta="Los mejores sin mirar el peso" />
          {p4pHeadline ? <Headline headline={p4pHeadline} secondary /> : null}
          <div className="ppg">
            {p4p.map((division, i) => (
              <DivisionCell
                key={division.division}
                division={division}
                index={i}
                title={division.division.startsWith("womens_") ? "Femenino" : "Masculino"}
                champions={champions}
                rankedDivisions={rankedDivisions}
              />
            ))}
          </div>
        </JaulaBand>
      ) : null}

      <section className="band divs" aria-label="Categorías de peso">
        <div className="wrap">
          <WeightClassGroup id="gm-t" title="Categorías masculinas" divisions={men} female={false} />
          <WeightClassGroup id="gf-t" title="Categorías femeninas" divisions={women} female />
          <Legend />
        </div>
      </section>
    </div>
  );
}

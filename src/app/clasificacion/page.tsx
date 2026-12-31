import type { Metadata } from "next";
import { cookies } from "next/headers";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ListHeader } from "@/components/broadcast/list-header";
import { Rotulo } from "@/components/broadcast/rotulo";
import { HeadlineSegs, Titular } from "@/components/broadcast/titular";
import { RankingDivisionCard } from "@/components/ranking-division-card";
import { RankingJumpBar } from "@/components/ranking-jump-bar";
import { RankingModes } from "@/components/ranking-modes";
import { formatDate } from "@/lib/format";
import { getRankings } from "@/lib/queries/rankings";
import { getRankingsMeta } from "@/lib/queries/rankings-meta";
import {
  championsById,
  metaMovementHeadline,
  metaNumberOneNotice,
  movementHeadline,
  poundForPoundHeadline,
  rankedDivisionById,
  unbeatenHeadline,
  type RankingHeadline,
} from "@/lib/ranking-headlines";
import { divisionGroup, divisionJump } from "@/lib/ranking-jumps";
import { parseRankingMode, RANKING_MODE_COOKIE, type RankingModeKey } from "@/lib/ranking-mode";
import type { DivisionRanking } from "@/lib/types";

import "./clasificacion.css";

// Los rankings oficiales se actualizan por snapshots (cadencia diaria/semanal),
// no en vivo. ISR: servir estático y revalidar cada hora en vez de consultar la BD
// en cada request (#33).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Ranking UFC: campeones y top 15 por división",
  description:
    "Los rankings oficiales de la UFC: el libra por libra y la clasificación de cada división, con su campeón y su top 15, masculina y femenina.",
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

function Legend({ against = "Respecto a la clasificación anterior" }: { against?: string }) {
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
      <li>{against}</li>
    </ul>
  );
}

// The weight classes' band: men, women and the legend. The same for both
// rankings; `against` is what the arrows compare with.
function WeightClassesBand({ divisions, against }: { divisions: DivisionRanking[]; against?: string }) {
  const men = divisions.filter((d) => divisionGroup(d.division) === "men");
  const women = divisions.filter((d) => divisionGroup(d.division) === "women");
  return (
    <section className="band divs" aria-label="Categorías de peso">
      <div className="wrap">
        <WeightClassGroup id="gm-t" title="Categorías masculinas" divisions={men} female={false} />
        <WeightClassGroup id="gf-t" title="Categorías femeninas" divisions={women} female />
        <Legend against={against} />
      </div>
    </section>
  );
}

// [dat-1] The two lines under the «Periodistas | Meta» switch
// (maqueta-pub/a.html, option A, chosen by the owner 15-dic).
const ABOUT_MEDIA = (
  <>
    El de siempre: lo <b>votan periodistas</b> de MMA. Trae el libra por libra.
  </>
);
const ABOUT_META = (
  <>
    Lo <b>calcula un modelo de la UFC</b> con los datos de cada pelea. Es el que ufc.com enseña primero, y no tiene
    libra por libra.
  </>
);

// [dat-1] The ranking the visitor chose last (the switch's session cookie), so
// a reload paints it straight away instead of the journalists' first (juez de
// R2, 15-dic). Reading cookies costs nothing here: the root layout already
// reads headers() for the CSP nonce, so every page renders per request.
async function rememberedRankingMode(): Promise<RankingModeKey> {
  try {
    return parseRankingMode((await cookies()).get(RANKING_MODE_COOKIE)?.value) ?? "media";
  } catch {
    return "media";
  }
}

export default async function ClasificacionPage() {
  const [{ snapshotDate, updatedDate, divisions }, metaRankings] = await Promise.all([
    getRankings(),
    getRankingsMeta(),
  ]);

  // [dat-5] ufc.com's own date («Last updated»), not the day we collected it;
  // the collection day only when ufc.com's line is missing or unreadable.
  const shownDate = updatedDate ?? snapshotDate;
  const meta = shownDate ? (
    <>
      Rankings oficiales de la UFC · actualizados el <b>{formatDate(shownDate)}</b>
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

  const headline = movement ? <HeadlineSegs segs={movement.segs} /> : "Libra por libra y por división";
  const lede = movement?.lede ? <HeadlineSegs segs={movement.lede} /> : undefined;
  const body = (
    <>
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

      <WeightClassesBand divisions={divisions} />
    </>
  );

  // [dat-1] No Meta ranking (the table missing, empty or failing): the page
  // exactly as before, no switch.
  if (!metaRankings) {
    return (
      // .clasif: the root every rule of clasificacion.css hangs from (it stays
      // loaded after a client-side navigation; see its header). .no-watermark: the
      // avatar watermark (globals.css) is covered by the bands on every pixel here
      // (0 pixels differ, 30-nov), so it is not downloaded for nothing.
      <div className="clasif no-watermark">
        <ListHeader title="Clasificación" meta={meta} headline={headline} lede={lede} />

        <RankingJumpBar jumps={jumps} />

        {body}
      </div>
    );
  }

  // The Meta: its own lists, headline and date; no pound for pound, so neither
  // its band nor its chips in the bar.
  const metaDivisions = metaRankings.divisions;
  const metaMovement = metaMovementHeadline(metaDivisions);
  // [dat-1] The owner (15-dic) fears nobody presses the switch: in
  // «Periodistas», a line in the heading (under the switch) when the Meta has another #1.
  const news = metaNumberOneNotice(divisions, metaDivisions);
  const notice = news
    ? {
        body: (
          <>
            En el ranking Meta de la UFC, <b>{news.fighterName}</b> ya es nº1 del {news.inSentence}
            {news.others > 0
              ? `, y hay otro nº1 en ${news.others} ${news.others === 1 ? "división" : "divisiones"} más`
              : null}
          </>
        ),
        to: "meta" as const,
        anchor: news.anchor,
        label: `Ver el peso ${news.inSentence} en el ranking Meta`,
      }
    : undefined;
  return (
    <RankingModes
      initial={await rememberedRankingMode()}
      views={[
        {
          key: "media",
          tab: "Periodistas",
          notice,
          rotuloMeta: meta,
          about: ABOUT_MEDIA,
          headline,
          lede,
          jumps,
          body,
        },
        {
          key: "meta",
          tab: "Meta",
          rotuloMeta: (
            <>
              Ranking Meta de la UFC · actualizado el <b>{formatDate(metaRankings.updatedDate)}</b>
            </>
          ),
          about: ABOUT_META,
          headline: metaMovement ? <HeadlineSegs segs={metaMovement.segs} /> : "Por división, sin libra por libra",
          lede: metaMovement?.lede ? <HeadlineSegs segs={metaMovement.lede} /> : undefined,
          jumps: metaDivisions.map((d) => divisionJump(d.division, d.label)),
          body: <WeightClassesBand divisions={metaDivisions} against="Respecto al Meta anterior" />,
        },
      ]}
    />
  );
}

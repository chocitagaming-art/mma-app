import Link from "next/link";
import type { ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { FaceOff } from "@/components/broadcast/face-off";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred } from "@/components/broadcast/split-bar";
import { fightCompetitorToFaceOff } from "@/components/fight/fight-face-off";
import { EventCountdown } from "@/components/home/event-countdown";
import { LiveCtaButton } from "@/components/live/live-cta-button";
import { SearchHero } from "@/components/search-hero";
import { splitEventName } from "@/lib/event-card";
import { rankPlate } from "@/lib/fighter-rank";
import { formatDate, formatRecord, formatWeightClass } from "@/lib/format";
import { carteleraLabel, predictLink } from "@/lib/home-hero";
import { firstSegmentStart } from "@/lib/live-event";
import { marketFavorite } from "@/lib/odds";
import { buildTapeRows } from "@/lib/tale-tape";
import { formatFechaVeladaCorta } from "@/lib/ufc-today";
import type { EventBout, FightDetail, NextEventHero } from "@/lib/types";

// THE home hero (s22, tanda 5, final/v2/portada.html §1 «Cabecera C»): the
// next main event's face-off over the arena, ONCE. It merges the old hero
// («Inteligencia de combate» + the short) with UpNextHero: the h1, the search
// box and ONE red button («Predecir <estelar>») on top, the two corners at full
// height on the sides, «Próxima velada» with the countdown and «Favorito de las
// casas» in the centre, and the tape with the co-main under it. Always dark
// (`.air` + `dark`), also with the light theme. The shorts moved to the ticker
// («▶ Shorts», decision 1 of 27-nov): nothing plays in the hero.
//
// Without a card (no event, or its main event still unknown) there is no
// face-off to draw: the same stage keeps the h1, the search, the buttons and,
// with an event, its «Próxima velada» panel.

function Top({ predict, event }: { predict: { href: string; label: string }; event: NextEventHero | null }) {
  return (
    <div className="hh__top">
      <h1 className="hh__h" id="h1">
        <span className="ln">Inteligencia</span>
        <span className="ln">
          de <em>combate</em>
        </span>
      </h1>
      <p className="hh__p">Estadísticas, cara a cara y predicciones de cada combate de la UFC.</p>
      {/* Where it was (enmienda T5): the search with its three groups and the star (1.3-1.7). */}
      <div className="hh__search">
        <SearchHero />
      </div>
      <div className="hh__act">
        <Link className="btn btn--go" href={predict.href} data-hero-predict="">
          {predict.label}
          <ArrowIcon />
        </Link>
        {event ? (
          <Link className="btn btn--line" href={`/eventos/${event.id}`}>
            {carteleraLabel(event)}
            <ArrowIcon />
          </Link>
        ) : null}
        {/* 1.16: in progress or < 24 h, «Ver en directo» → /en-vivo, in line. */}
        <LiveCtaButton look="broadcast" />
      </div>
    </div>
  );
}

function NextPanel({ event, fight }: { event: NextEventHero; fight: FightDetail | null }) {
  const { series } = splitEventName(event.name);
  const dateLabel = formatFechaVeladaCorta(event) ?? formatDate(event.eventDate);
  const times = {
    startTime: event.startTime,
    prelimsTime: event.prelimsTime,
    earlyPrelimsTime: event.earlyPrelimsTime,
  };
  // The countdown only with a REAL time (final/ficha.html §2): without one it
  // would count to midnight UTC of the day, a guess.
  const hasTime = firstSegmentStart({ eventDate: null, ...times }) != null;
  const market = fight ? marketFavorite(fight.oddsRed, fight.oddsBlue) : null;
  return (
    <>
      <Rotulo
        as="h2"
        major
        title="Próxima velada"
        meta={
          <>
            {/* 1.12: the date is a LINK to /ufc-hoy, «Horarios en España» as
                its accessible name (WCAG 2.5.3: it contains the visible text). */}
            <Link className="hh__when" href="/ufc-hoy">
              <span className="sr">Horarios en España: </span>
              <b>{dateLabel}</b>
            </Link>
            {series ? <span className="hide-s"> · {series}</span> : null}
            {/* 1.13: the venue. The broadcast channel left for good (i9, 29-nov). */}
            {event.location ? ` · ${event.location}` : null}
          </>
        }
      />
      {hasTime ? <EventCountdown look="clock" eventDate={null} {...times} /> : null}
      {fight && market ? (
        <CasasPred
          redImplied={market.redImplied}
          redName={fight.red.name}
          blueName={fight.blue.name}
          aside={fight.weightClass ? formatWeightClass(fight.weightClass) : null}
        />
      ) : fight ? (
        <div className="fin">
          <div className="fin__m">
            <span className="plate plate--dim">Estelar</span>
            {fight.weightClass ? <span className="plate plate--line">{formatWeightClass(fight.weightClass)}</span> : null}
          </div>
          <p className="fin__p">Las casas aún no tienen cuota.</p>
        </div>
      ) : null}
    </>
  );
}

function CoMain({ bout }: { bout: EventBout }) {
  const side = (f: EventBout["red"]) => {
    const rank = rankPlate(f.rank);
    return (
      <>
        {f.id != null ? <Link href={`/fighters/${f.id}`}>{f.name}</Link> : f.name}{" "}
        <small>
          {rank ? `${rank} · ` : null}
          {formatRecord(f.wins, f.losses, f.draws)}
        </small>
      </>
    );
  };
  return (
    <div className="co">
      <span className="plate plate--dim">
        Co-estelar{bout.weightClass ? ` · ${formatWeightClass(bout.weightClass)}` : ""}
      </span>
      <span className="co__m">
        {side(bout.red)}
        <span className="vsx">vs</span>
        {side(bout.blue)}
      </span>
    </div>
  );
}

export function HomeHero({
  event,
  fight,
  coMain,
}: {
  event: NextEventHero | null;
  /** The main event's detail (getFightDetail): odds and tape. */
  fight: FightDetail | null;
  coMain: EventBout | null;
}) {
  const main = event?.mainEvent ?? null;
  const predict = predictLink(main);
  const top = <Top predict={predict} event={event} />;

  if (!event || !main || !fight || fight.red.id == null || fight.blue.id == null) {
    // No face-off: the same arena stage, the top and the panel (if any).
    return (
      <section className="cara cara--portada cara--solo air dark" data-face-off="home-hero-solo" aria-labelledby="h1">
        <div className="cara__fondo" aria-hidden="true"></div>
        <div className="cara__velo" aria-hidden="true"></div>
        <div className="wrap cara__head">{top}</div>
        {event ? (
          <div className="wrap cara__solo">
            <div className="panel">
              <NextPanel event={event} fight={fight} />
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  const red = { ...fightCompetitorToFaceOff(fight.red, fight.weightClass), rank: rankPlate(main.red.rank) };
  const blue = { ...fightCompetitorToFaceOff(fight.blue, fight.weightClass), rank: rankPlate(main.blue.rank) };
  const after: ReactNode = (
    <div className="cfoot">
      {coMain ? <CoMain bout={coMain} /> : <span />}
      <div className="acts">
        <Link className="btn btn--ink" href={`/eventos/${event.id}`}>
          Ver la cartelera
          <ArrowIcon />
        </Link>
        <Link className="btn btn--line" href={`/fights/${main.fightId}`}>
          Analizar el cara a cara
          <ArrowIcon />
        </Link>
      </div>
    </div>
  );

  return (
    <FaceOff
      variant="portada"
      labelledBy="h1"
      // The first screen: the photos (the standing «upper body» copy, never
      // ufc.com's original PNG) are the LCP candidates.
      loading="eager"
      fetchPriority="high"
      red={red}
      blue={blue}
      head={top}
      panel={<NextPanel event={event} fight={fight} />}
      tape={buildTapeRows(fight.red, fight.blue, { lastFight: true })}
      after={after}
    />
  );
}

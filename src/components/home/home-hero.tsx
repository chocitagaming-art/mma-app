import Link from "next/link";
import type { ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { FaceOff } from "@/components/broadcast/face-off";
import { Rotulo } from "@/components/broadcast/rotulo";
import type { FaceOffFighter } from "@/components/broadcast/face-off";
import { CasasPred } from "@/components/broadcast/split-bar";
import { fightCompetitorToFaceOff } from "@/components/fight/fight-face-off";
import { EventCountdown } from "@/components/home/event-countdown";
import { LiveCtaButton } from "@/components/live/live-cta-button";
import { SearchHero } from "@/components/search-hero";
import { splitEventName } from "@/lib/event-card";
import { rankPlate } from "@/lib/fighter-rank";
import { formatDate, formatRecord, formatWeightClass } from "@/lib/format";
import { carteleraLabel, panelWhen, predictLink } from "@/lib/home-hero";
import { firstSegmentStart, resolveLivePhase } from "@/lib/live-event";
import { marketFavorite } from "@/lib/odds";
import { sedeCorta } from "@/lib/sede";
import { buildTapeRows } from "@/lib/tale-tape";
import type { EventBout, FightCompetitor, FightDetail, NextEventHero } from "@/lib/types";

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

function Top({
  predict,
  event,
  liveReserve,
}: {
  predict: { href: string; label: string };
  event: NextEventHero | null;
  liveReserve: boolean;
}) {
  return (
    <div className="hh__top">
      <h1 className="hh__h" id="h1">
        <span className="ln">Estadísticas</span>{" "}
        <span className="ln">
          y <em>predicciones</em>
        </span>{" "}
        <span className="ln ln--s">de cada combate de la UFC</span>
      </h1>
      <p className="hh__p">Cara a cara, cuotas de las casas y resultados en directo, en español.</p>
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
      </div>
      {/* 1.16: in progress or < 24 h, «Ver en directo» → /en-vivo. It comes after
          mounting (/api/live/now), on a row of its own: when the server already
          sees the card within 24 h (or on), that row is kept (data-reserve,
          retransmision.css §21) and the button no longer pushes the corners and
          the panel down when it arrives. */}
      <div className="hh__live" data-reserve={liveReserve ? "true" : "false"}>
        <LiveCtaButton look="broadcast" />
      </div>
    </div>
  );
}

function NextPanel({ event, fight }: { event: NextEventHero; fight: FightDetail | null }) {
  const { series } = splitEventName(event.name);
  // «Sáb 5 dic · 16:00» (final/v2/portada.html §1): the day and the first
  // segment's time in Spain, both inside the link to /ufc-hoy.
  const when = panelWhen(event);
  const venue = sedeCorta(event.location);
  const times = {
    startTime: event.startTime,
    prelimsTime: event.prelimsTime,
    earlyPrelimsTime: event.earlyPrelimsTime,
  };
  // The countdown only with a REAL time (final/ficha.html §2): without one it
  // would count to midnight UTC of the day, a guess.
  const hasTime = firstSegmentStart({ eventDate: null, ...times }) != null;
  // No market against a rival still to be named: it would read «a TBD un 40 %».
  const market =
    fight && fight.red.id != null && fight.blue.id != null ? marketFavorite(fight.oddsRed, fight.oddsBlue) : null;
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
              {/* One flex item, so a long date wraps as a sentence; «· 02:00» never parts. */}
              <span>
                <b>{when?.day ?? formatDate(event.eventDate)}</b>
                {when?.time ? ` ·\u00a0${when.time}` : null}
              </span>
            </Link>
            {series ? <span className="hide-s"> · {series}</span> : null}
            {/* 1.13: the venue, short («The Venue, Riad»). The broadcast channel left for good (i9, 29-nov). */}
            {venue ? ` · ${venue}` : null}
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

/** A corner whose fighter is still to be named (6.15): «Por confirmar», no
 * record, no photo (the silhouette of the division), no link. */
function cornerOf(c: FightCompetitor, division: string | null, rank: number | null): FaceOffFighter {
  if (c.id == null) {
    return { id: null, name: "Por confirmar", record: "—", headshotUrl: null, division, rank: null };
  }
  const fighter = { ...fightCompetitorToFaceOff(c, division), rank: rankPlate(rank) };
  // The maquette's portrait (final/v2/portada.html §1): ufc.com's
  // athlete_bio_full_body cut, head to waist at 460×700, over the standing
  // figure (185×649: small on desktop, blurry cut at the waist). The face-off
  // picks the standing photo first whenever there is one, so it is left out
  // here; FighterFullBody still turns the bio to face the centre by its token.
  if (fighter.fullBodyUrl?.includes("athlete_bio_full_body")) {
    return { ...fighter, standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null };
  }
  return fighter;
}

/**
 * The arena photo is the home's LCP (measured: Lighthouse and e2e/portada-lcp
 * .spec.ts), and a CSS background (.cara__fondo, var(--img-pabellon)): the
 * browser only finds it after the stylesheet. Preloaded with high priority,
 * the copy the stylesheet will pick at that width (retransmision.css: the
 * phone crop up to 640 px). React hoists these <link>s into <head>.
 */
export function ArenaPreload() {
  return (
    <>
      <link rel="preload" as="image" href="/hero/arena-movil.v1.webp" media="(max-width: 640px)" fetchPriority="high" />
      <link rel="preload" as="image" href="/hero/arena.v1.webp" media="(min-width: 641px)" fetchPriority="high" />
    </>
  );
}

export function HomeHero({
  event,
  fight,
  coMain,
  now = new Date(),
}: {
  event: NextEventHero | null;
  /** The main event's detail (getFightDetail): odds and tape. */
  fight: FightDetail | null;
  coMain: EventBout | null;
  /** The render's clock (tests pin it): whether to keep the live button's row. */
  now?: Date;
}) {
  const main = event?.mainEvent ?? null;
  const predict = predictLink(main);
  // Known limit, accepted: the page is ISR (revalidate 1800), so on entering or
  // leaving the 24 h window this can run up to 30 min late: an empty 48 px row,
  // or a small shift when the button arrives. Only around that edge.
  const liveReserve = event != null && resolveLivePhase(event, now) !== "none";
  const top = <Top predict={predict} event={event} liveReserve={liveReserve} />;

  // A rival still to be named keeps the face-off with an empty corner (6.15);
  // only with NEITHER fighter known is there no face-off to draw.
  if (!event || !main || !fight || (fight.red.id == null && fight.blue.id == null)) {
    // No face-off: the same arena stage, the top and the panel (if any).
    return (
      <>
        <ArenaPreload />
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
      </>
    );
  }

  const red = cornerOf(fight.red, fight.weightClass, main.red.rank);
  const blue = cornerOf(fight.blue, fight.weightClass, main.blue.rank);
  const bothKnown = fight.red.id != null && fight.blue.id != null;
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
    <>
      <ArenaPreload />
      <FaceOff
        variant="portada"
        labelledBy="h1"
        // The first screen: eager, but NOT high. The LCP is the arena behind
        // (ArenaPreload, high); two more «high» requests only compete with it.
        loading="eager"
        fetchPriority="auto"
        red={red}
        blue={blue}
        head={top}
        panel={<NextPanel event={event} fight={fight} />}
        // No tape against an empty corner: there is nothing to compare yet.
        tape={bothKnown ? buildTapeRows(fight.red, fight.blue, { lastFight: true }) : []}
        after={after}
      />
    </>
  );
}

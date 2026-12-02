import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { FaceOff, type FaceOffFighter } from "@/components/broadcast/face-off";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { EventCardRow } from "@/components/evento/card-row";
import { FavoriteTallyBox } from "@/components/evento/favorite-tally";
import { EventCountdown } from "@/components/home/event-countdown";
import { LastWinnerFigure } from "@/components/home/last-winner-figure";
import { favoriteTally, lastEventWinner, mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { rankPlate } from "@/lib/fighter-rank";
import { formatDate, formatRecord } from "@/lib/format";
import { firstSegmentStart } from "@/lib/live-event";
import type { WinnerBody } from "@/lib/queries/event-form";
import { ciudadDeLaSede } from "@/lib/sede";
import { diaLogicoDeVelada } from "@/lib/ufc-today";
import type { LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// «SIN VELADA» on /en-vivo (tanda 6b, piece B10; final/v2/directo.html, the
// `idle` view, and its styles in app/en-vivo/directo-sin.css under .dir).
//
// - «Ahora no hay velada en directo», then the next main event face to face
//   over the cage: the system's FaceOff (face-off.tsx is not touched, it is
//   used as is), so the two 460 px figures keep the heights §20 already
//   measures at 390 px. The h1 and its line go in the head; the countdown
//   (EventCountdown, the clock look) and the buttons in the centre panel.
// - «Ver la cartelera» is THE red button; «Cara a cara del estelar» goes to the
//   fight. Without a known main event, the same words with no corners; without
//   any next event, «Ver próximos eventos».
// - «Así acabó la última»: the home's «Resultados» pieces (headline from the
//   main event, FavoriteTallyBox, EventCardRow, «Ver el evento completo»),
//   inside .hres so they take the home's own rules. favoriteTally as is.
//   h-13 (2-dic): with the main event's winner, his full-body figure between
//   the headline and the box, the home's own (LastWinnerFigure, laid out by
//   portada-resultados.css from 901 px); unlike the home, also on a phone and
//   a tablet, as a small row (directo-sin.css).
// - No live region: the page's p.sr is the one (amendment 10).
// Server component: the extras (getNextEventHero / getLastEventResults) come
// from loadLiveExtras; nothing here reads the database.

const DAY = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SPAIN_HOUR = new Intl.DateTimeFormat("es-ES", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Madrid" });

export type IdleLead = {
  /** «Adesanya vs. Magomedov», or the event's name when a corner is unknown. */
  who: string;
  /** «sábado 5 de diciembre»: the velada's day in Spain, as the countdown counts it. */
  day: string | null;
  /** «Riad». */
  city: string | null;
  /** «esa tarde», «esa noche» (it starts at 21:00 or later in Spain) or «ese día» (no time yet). */
  when: "esa tarde" | "esa noche" | "ese día";
};

/** The line under the h1, from the data (nothing fixed from the mock-up). */
export function idleLead(hero: NextEventHero): IdleLead {
  const main = hero.mainEvent;
  const known = main != null && main.red.id != null && main.blue.id != null;
  const who = known
    ? `${displayLastName(main.red.name) || main.red.name} vs. ${displayLastName(main.blue.name) || main.blue.name}`
    : hero.name;
  const key = diaLogicoDeVelada(hero);
  const first = firstSegmentStart(hero);
  let when: IdleLead["when"] = "ese día";
  if (first) {
    const hour = Number(SPAIN_HOUR.format(first));
    when = hour >= 21 || hour < 6 ? "esa noche" : "esa tarde";
  }
  return {
    who,
    day: key ? DAY.format(new Date(`${key}T00:00:00Z`)).replace(",", "") : null,
    city: ciudadDeLaSede(hero.location),
    when,
  };
}

function Head({ hero }: { hero: NextEventHero | null }) {
  const lead = hero ? idleLead(hero) : null;
  return (
    <div className="idle__top">
      <h1 className="idle__h" id="idle-h">
        Ahora no hay <span>velada en directo</span>
      </h1>
      <p className="idle__p">
        {lead ? (
          <>
            La próxima, <b>{lead.who}</b>
            {lead.day ? (
              <>
                , el <b>{lead.day}</b>
              </>
            ) : null}
            {lead.city ? ` en ${lead.city}` : null}. Esta página se enciende sola {lead.when}.
          </>
        ) : (
          <>El día de cada velada, esta página sigue la cartelera en directo: el combate que está en la jaula y cada resultado según cae.</>
        )}
      </p>
    </div>
  );
}

/** The countdown (only with a real time: without one it would count to a guess) and the buttons. */
function Panel({ hero }: { hero: NextEventHero }) {
  const times = { startTime: hero.startTime, prelimsTime: hero.prelimsTime, earlyPrelimsTime: hero.earlyPrelimsTime };
  const hasTime = firstSegmentStart({ eventDate: null, ...times }) != null;
  const main = hero.mainEvent;
  return (
    <>
      {hasTime ? (
        <EventCountdown look="clock" eventDate={null} {...times} />
      ) : (
        <p className="idle__notime">Horario por confirmar</p>
      )}
      <div className="idle__act">
        <Link className="btn btn--go" href={`/eventos/${hero.id}`}>
          Ver la cartelera
          <ArrowIcon />
        </Link>
        {main && main.red.id != null && main.blue.id != null ? (
          <Link className="btn btn--line" href={`/fights/${main.fightId}`}>
            Cara a cara del estelar
            <ArrowIcon />
          </Link>
        ) : null}
      </div>
    </>
  );
}

/** A corner of the next main event; one still to be named is «Por confirmar», with no photo and no link. */
function corner(f: NextEventHeroFighter, division: string | null): FaceOffFighter {
  if (f.id == null) {
    return { id: null, name: "Por confirmar", record: "—", headshotUrl: null, division, rank: null };
  }
  // The home hero's rule (home-hero.tsx): ufc.com's head-to-waist bio cut
  // (460×700, the mock-up's portrait) wins over the small standing figure.
  const bio = f.fullBodyUrl?.includes("athlete_bio_full_body") ?? false;
  return {
    id: f.id,
    name: f.name,
    nickname: f.nickname,
    nationality: f.nationality,
    record: formatRecord(f.wins, f.losses, f.draws),
    rank: rankPlate(f.rank),
    headshotUrl: f.headshotUrl,
    fullBodyUrl: f.fullBodyUrl,
    standingBodyUrl: bio ? null : f.standingBodyUrl,
    standingBodyUrlL: bio ? null : (f.standingBodyUrlL ?? null),
    standingBodyUrlR: bio ? null : (f.standingBodyUrlR ?? null),
    division,
  };
}

function Stage({ hero }: { hero: NextEventHero | null }) {
  const main = hero?.mainEvent ?? null;
  if (hero && main && (main.red.id != null || main.blue.id != null)) {
    return (
      <FaceOff
        variant="evento"
        labelledBy="idle-h"
        loading="eager"
        red={corner(main.red, main.weightClass)}
        blue={corner(main.blue, main.weightClass)}
        head={<Head hero={hero} />}
        panel={<Panel hero={hero} />}
        tape={[]}
      />
    );
  }
  // No face-off to draw: the same stage with the head and, with an event, its panel.
  return (
    <section className="cara air" aria-labelledby="idle-h">
      <div className="cara__fondo" aria-hidden="true"></div>
      <div className="cara__velo" aria-hidden="true"></div>
      <div className="wrap idle__solo">
        <Head hero={hero} />
        {hero ? (
          <div className="panel">
            <Panel hero={hero} />
          </div>
        ) : (
          <div className="idle__act">
            <Link className="btn btn--go" href="/eventos?view=proximos">
              Ver próximos eventos
              <ArrowIcon />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Recap({ event, winnerBody }: { event: LastEventResults; winnerBody: WinnerBody | null }) {
  const main = mainBoutOf(event.bouts);
  const winner = lastEventWinner(event);
  const headline = main ? mainResultHeadline(main) : null;
  const tally = favoriteTally(event.bouts);
  const cardLabel = event.bouts.some((b) => b.cardSegment === "main") ? "Cartelera estelar" : "Cartelera";
  // getLastEventResults cuts the main card: no total of fights is stated (it would lie).
  const meta = [event.eventDate ? formatDate(event.eventDate) : null, ciudadDeLaSede(event.location), cardLabel].filter(
    Boolean,
  );
  return (
    <section className="band band--2 hres idle__recap" aria-labelledby="recap-t">
      <div className="wrap">
        <Rotulo
          major
          id="recap-t"
          title="Así acabó la última"
          meta={
            <>
              <b>{event.name}</b> · {meta.join(" · ")}
            </>
          }
        />
        {headline || tally ? (
          <div
            className={["res-top", tally ? null : "res-top--solo", winner ? "res-top--win" : null].filter(Boolean).join(" ")}
          >
            {headline ? (
              <Titular secondary lede={headline.lede || undefined}>
                {headline.pre}
                {headline.figure ? <b>{headline.figure}</b> : null}
                {headline.post}
              </Titular>
            ) : (
              <span />
            )}
            {winner ? (
              <LastWinnerFigure
                winner={winner}
                body={winnerBody}
                method={main?.method ?? null}
                division={main?.weightClass ?? null}
                captionId="recap-win-c"
              />
            ) : null}
            {tally ? (
              <FavoriteTallyBox tally={tally} sections={[{ key: "main", label: cardLabel, bouts: event.bouts }]} />
            ) : null}
          </div>
        ) : null}
        <ol className="board" aria-label={cardLabel}>
          {event.bouts.map((bout) => (
            <EventCardRow
              key={bout.fightId}
              bout={bout}
              past
              showRanks={false}
              eventDate={event.eventDate}
              form={null}
              formCutoff={null}
              fold={false}
            />
          ))}
        </ol>
        <div className="res-foot">
          <p className="meta">
            El % es lo que las casas de apuestas daban a su favorito: es el mercado, no el modelo.
          </p>
          <Link className="btn btn--line" href={`/eventos/${event.id}`}>
            Ver el evento completo
            <ArrowIcon />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function LiveIdle({
  hero,
  last,
  lastWinnerBody = null,
}: {
  hero: NextEventHero | null;
  last: LastEventResults | null;
  /** The body photos of last's main event winner (loadLiveExtras); null falls back to his headshot. */
  lastWinnerBody?: WinnerBody | null;
}) {
  return (
    <div className="idle">
      <Stage hero={hero} />
      {last ? <Recap event={last} winnerBody={lastWinnerBody} /> : null}
    </div>
  );
}

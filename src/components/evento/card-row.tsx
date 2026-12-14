import Link from "next/link";

import { ResultMark, type FightResult } from "@/components/broadcast/result-mark";
import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Pais } from "@/components/country-flag";
import { CardRowShell } from "@/components/evento/card-row-shell";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { PlateFace } from "@/components/plate-face";
import {
  cardPick,
  formSquares,
  formSummary,
  type CardPick,
  type FighterForm,
} from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { rankPlate } from "@/lib/fighter-rank";
import { isNoContestMethod } from "@/lib/fight-result";
import { computeAge } from "@/lib/fighter-highlights";
import {
  formatHeight,
  formatMethod,
  formatReach,
  formatRecord,
  formatStance,
  formatWeightClass,
} from "@/lib/format";
import { toAmericanOdds } from "@/lib/odds";
import type { MirrorRow } from "@/lib/tale-tape";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// ONE ROW of the event card in the Retransmisión design (s22, tanda 4, part
// «evento», final/v2/evento-pasado.html and evento-proximo.html): a variant of
// its own. 🪤 It is NOT EventBoutRow: that one is the live scoreboard's row
// (/ufc-hoy and this page while the event is live) and the cancelled fights'.
// Here: the division (with «Título» and the fight
// bonus), each corner's face (the winner in colour, the loser in grey; no
// photo → silhouette), name, record and odds, the result and the bookmakers'
// favourite, and the fold with each one's last five UFC fights (newest on the
// LEFT, DESIGN.md §6) and the physical comparison (5.19). The whole row links
// to the fight (5.18).

function BonoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="14.5" r="5.5" />
      <path d="M8 3h8l-2.6 6.2M8 3l2.6 6.2" />
    </svg>
  );
}

/** «Actuación de la noche» / «Pelea de la noche»: from fight_bonuses only. */
export function BonusPlate({ long, short }: { long: string; short?: string }) {
  return (
    <span className="plate plate--bono">
      <BonoIcon />
      {short ? (
        <>
          <span className="b-l" aria-hidden="true">
            {long}
          </span>
          <span className="b-s" aria-hidden="true">
            {short}
          </span>
          <span className="sr">{long}</span>
        </>
      ) : (
        long
      )}
    </span>
  );
}

function boutResult(bout: EventBout, fighter: EventBoutFighter): FightResult | null {
  if (bout.winnerId != null) return bout.winnerId === fighter.id ? "win" : "loss";
  if (!bout.method) return null;
  return isNoContestMethod(bout.method) ? "nc" : "draw";
}

export type CardFace = "plate" | "bust";

/**
 * The bust's own box: the ESPN 600×436 head-and-shoulders photo at 88 px high
 * (76 on a phone), centred over the 76/60 px column and standing on its foot.
 * The column is as tall as the photo (evento.css), so the bust never paints
 * over the row above (Codex, 11-dic). 🪤 Tailwind's max-[701px] is
 * «width < 701px», the same ≤ 700 px as evento.css's max-width: 700px.
 */
export const BUST_BOX =
  "absolute bottom-0 left-1/2 -translate-x-1/2 h-[88px] w-[121px] max-[701px]:h-[76px] max-[701px]:w-[105px]";

/**
 * A row with a result, on one line (≥ 1101 px), also carries the method, the
 * round and the odds: there the bust is 80 px high over a 64 px column, so
 * the names keep the width they had with the 56 px box (evento.css).
 */
export const BUST_BOX_RESULT = `${BUST_BOX} min-[1101px]:h-[80px] min-[1101px]:w-[110px]`;

function Corner({
  bout,
  fighter,
  side,
  past,
  showRank,
  face,
}: {
  bout: EventBout;
  fighter: EventBoutFighter;
  side: "r" | "b";
  past: boolean;
  showRank: boolean;
  face: CardFace;
}) {
  const result = past ? boutResult(bout, fighter) : null;
  const odds = side === "r" ? bout.oddsRed : bout.oddsBlue;
  const american = odds != null && odds > 1 ? toAmericanOdds(odds) : null;
  const cls = [
    "fr__f",
    `fr__f--${side}`,
    result === "win" ? "win" : null,
    result === "loss" ? "lose" : null,
  ]
    .filter(Boolean)
    .join(" ");
  const rank = showRank ? rankPlate(fighter.rank) : null;
  // [juez-10] The «·» between the record and the odds, on the side the line
  // starts from: when the odds drop to a second line, evento.css hides it.
  const dot = <span className="fr__dot"> · </span>;
  return (
    <span className={cls} data-corner={side === "r" ? "red" : "blue"}>
      {result ? <ResultMark result={result} role="img" /> : null}
      {face === "bust" ? (
        // caras-busto (the owner, 11-dic, option A of maqueta-cabezas): no box,
        // a bigger bust standing on a thin rule and rising above it. The
        // cutout carries only «relative», so these utilities place it
        // (twMerge); the mask and the rule live in evento.css.
        <span className={result ? "fr__av fr__av--bust fr__av--res" : "fr__av fr__av--bust"}>
          <FighterHeadshot
            name={fighter.name}
            headshotUrl={fighter.headshotUrl}
            division={bout.weightClass}
            variant="cutout"
            sizes="121px"
            quality="base"
            className={result ? BUST_BOX_RESULT : BUST_BOX}
          />
        </span>
      ) : (
        // The winner has no rule at the foot: the V and the bold name say it.
        <PlateFace
          name={fighter.name}
          headshotUrl={fighter.headshotUrl}
          division={bout.weightClass}
          corner={side === "r" ? "red" : "blue"}
          dim={result === "loss"}
          className="fr__av"
        />
      )}
      <span className="fr__n">
        <span className="fr__nm">{fighter.name}</span>
        <small>
          {/* banderas (the owner, 6-dic, lifts F4): the flag and the country in
              Spanish in each corner, also on the phone, in the small line under
              the name (it does not take the name's width). The line wraps (flex,
              retransmision.css), so no «·» after the country: a line would start
              with it. The rank stays glued to the record. */}
          <Pais nationality={fighter.nationality} />
          <span className="whitespace-nowrap">
            {rank ? <i>{rank} · </i> : null}
            {formatRecord(fighter.wins, fighter.losses, fighter.draws)}
            {american && side === "b" ? dot : null}
          </span>
          {american ? (
            <i className="fr__od whitespace-nowrap">
              {side === "r" ? dot : null}
              {american.replace("-", "−")}
            </i>
          ) : null}
        </small>
        {fighter.isPotn ? (
          <span className="fr__bono">
            <BonusPlate long="Actuación de la noche" short="Actuación" />
          </span>
        ) : null}
      </span>
    </span>
  );
}

function decimal(odds: number): string {
  return odds.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const CHECK = "M20 6.5 9.5 17 4 11.5";
const CROSS = "M17 7 7 17M7 7l10 10";

/** The bookmakers' favourite, past: «✓ Favorito · Casas: Stirling 62 %» / «✗ Sorpresa». */
function PastPick({ pick, decided }: { pick: CardPick; decided: boolean }) {
  if (pick.kind === "none") return <span className="hit hit--ko">Sin cuota</span>;
  if (pick.kind === "even") {
    return (
      <span className="hit" title="Favorito de las casas: ninguno, cuotas igualadas">
        Igualada
        <small>Casas: 50 % · 50 %</small>
      </span>
    );
  }
  const who = displayLastName(pick.name) || pick.name;
  const title = `Favorito de las casas: ${pick.name} · cuota ${decimal(pick.odds)}`;
  if (!decided || pick.hit == null) {
    return (
      <span className="hit" title={title}>
        Favorito de las casas
        <small>
          {who} {pick.pct} %
        </small>
      </span>
    );
  }
  return (
    <span className={pick.hit ? "hit hit--ok" : "hit hit--ko"} title={title}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={pick.hit ? CHECK : CROSS} />
      </svg>
      {pick.hit ? "Favorito" : "Sorpresa"}
      <small>
        Casas: {who} {pick.pct} %
      </small>
    </span>
  );
}

/** Upcoming: «Favorito de las casas · ADESANYA 59 %» (rotulo-casas). */
function NextPick({ pick }: { pick: CardPick }) {
  return (
    <span
      className="fr__fav"
      title={
        pick.kind === "fav"
          ? `Favorito de las casas: ${pick.name} · cuota ${decimal(pick.odds)}`
          : "Favorito de las casas"
      }
    >
      <span className="lbl">Favorito de las casas</span>
      {pick.kind === "fav" ? (
        <b>
          {displayLastName(pick.name) || pick.name} {pick.pct} %
        </b>
      ) : pick.kind === "even" ? (
        <b>Igualada · 50 %</b>
      ) : (
        <b className="none">Sin cuotas todavía</b>
      )}
    </span>
  );
}

function FormBlock({
  fighter,
  side,
  form,
  when,
}: {
  fighter: EventBoutFighter;
  side: "r" | "b";
  form: FighterForm | null | undefined;
  when: "past" | "upcoming";
}) {
  const summary = form ? formSummary(form, when) : null;
  const squares = form ? formSquares(form.fights) : [];
  return (
    <div className={`rx__f rx__f--${side}`}>
      <p className="rx__n">
        <span className={`cm cm--${side}`} aria-hidden="true" />
        {fighter.name}
      </p>
      {summary ? (
        <>
          <p className="rx__t">
            {summary.lead}
            <b>{summary.strong}</b> · {summary.count}
          </p>
          <ol
            className="racha"
            aria-label={`Últimos combates en la UFC de ${fighter.name}, del más reciente al más antiguo`}
          >
            {squares.map((sq, i) => (
              <li key={i} data-date={form?.fights[i]?.date ?? undefined}>
                <ResultMark result={sq.result} role="img" title={sq.label} label={sq.label} />
                <small aria-hidden="true">{sq.short}</small>
              </li>
            ))}
          </ol>
        </>
      ) : form === null || fighter.id == null ? (
        <p className="rx__e">Ahora mismo no podemos enseñar sus combates anteriores.</p>
      ) : (
        <>
          <p className="rx__t">
            <b>Debut en la UFC</b>
          </p>
          <p className="rx__e">
            {when === "past"
              ? "No tenía combates en la UFC antes de esta noche. Sus peleas en otras ligas están en su ficha."
              : "Todavía no tiene combates en la UFC. Sus peleas en otras ligas están en su ficha."}
          </p>
        </>
      )}
    </div>
  );
}

function parseEventDate(eventDate?: string | null): Date | undefined {
  if (!eventDate) return undefined;
  const date = new Date(`${String(eventDate).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The physical comparison of a bout, age AT THE EVENT; empty with nothing to compare. */
export function tapeRows(bout: EventBout, eventDate: string | null): MirrorRow[] {
  const { red, blue } = bout;
  const has = (f: EventBoutFighter) =>
    f.heightCm != null || f.reachCm != null || f.stance != null || f.birthDate != null;
  if (!has(red) && !has(blue)) return [];
  // Age AT THE EVENT: on a past card today's age would lie.
  const at = parseEventDate(eventDate);
  const redAge = computeAge(red.birthDate, at);
  const blueAge = computeAge(blue.birthDate, at);
  return [
    { key: "h", label: "Altura", red: formatHeight(red.heightCm), blue: formatHeight(blue.heightCm), redNum: red.heightCm, blueNum: blue.heightCm },
    { key: "r", label: "Alcance", red: formatReach(red.reachCm), blue: formatReach(blue.reachCm), redNum: red.reachCm, blueNum: blue.reachCm },
    { key: "a", label: "Edad", red: redAge != null ? String(redAge) : "—", blue: blueAge != null ? String(blueAge) : "—", redNum: null, blueNum: null },
    { key: "s", label: "Guardia", red: formatStance(red.stance), blue: formatStance(blue.stance), redNum: null, blueNum: null },
  ];
}

export function EventCardRow({
  bout,
  past,
  showRanks,
  eventDate,
  form,
  formCutoff,
  fold = true,
  face = "plate",
}: {
  /** "bust" on /eventos/[id] and /ufc-hoy (.evd, caras-busto); "plate" is the small face on its corner's plate (the home's «Resultados»). */
  face?: CardFace;
  bout: EventBout;
  past: boolean;
  showRanks: boolean;
  eventDate: string | null;
  /** Per fighter id; null when the query failed (the panel says so). */
  form: Record<number, FighterForm> | null;
  /** «21 nov 2026»: the date the streak stops at. */
  formCutoff: string | null;
  /** false: no fold (the home's «Resultados», which has no streak to show). */
  fold?: boolean;
}) {
  const pick = cardPick(bout);
  const decided = bout.winnerId != null || bout.method != null;
  const redLast = displayLastName(bout.red.name) || bout.red.name;
  const blueLast = displayLastName(bout.blue.name) || bout.blue.name;
  const winner =
    bout.winnerId == null ? null : bout.winnerId === bout.red.id ? redLast : bout.winnerId === bout.blue.id ? blueLast : null;
  const when = past ? "past" : "upcoming";
  const formOf = (f: EventBoutFighter) => (form === null ? null : f.id != null ? form[f.id] : undefined);
  const rows = tapeRows(bout, eventDate);
  const anySquares = [bout.red, bout.blue].some((f) => (formOf(f)?.fights.length ?? 0) > 0);

  const head = (
    <>
      <Link
        className="fr__go"
        href={`/fights/${bout.fightId}`}
        aria-label={`Ver la pelea: ${bout.red.name} contra ${bout.blue.name}${winner ? `, gana ${winner}` : ""}${
          bout.isFotn ? ", pelea de la noche" : ""
        }`}
      />
      <span className="fr__div">
        {formatWeightClass(bout.weightClass).replace(/^Peso /, "")}
        {bout.isTitleFight ? (
          <>
            <br />
            <span className="plate plate--gold" title="Pelea por el título">
              Título
            </span>
          </>
        ) : null}
        {bout.isFotn ? (
          <>
            <br />
            <BonusPlate long="Pelea de la noche" />
          </>
        ) : null}
      </span>
      <Corner bout={bout} fighter={bout.red} side="r" past={past} showRank={showRanks} face={face} />
      <span className="fr__vs">vs</span>
      <Corner bout={bout} fighter={bout.blue} side="b" past={past} showRank={showRanks} face={face} />
    </>
  );

  const info = past ? (
    <>
      <span className="fr__m">{decided && bout.method ? formatMethod(bout.method) : decided ? "—" : "Sin resultado todavía"}</span>
      <span className="fr__t">
        {bout.endRound ? `R${bout.endRound}` : ""}
        {bout.endRound && bout.endTime ? ` · ${bout.endTime}` : ""}
      </span>
      <span className="fr__p">
        <PastPick pick={pick} decided={decided} />
      </span>
    </>
  ) : (
    <span className="fr__p">
      <NextPick pick={pick} />
    </span>
  );

  const panel =
    !fold || (bout.red.id == null && bout.blue.id == null) ? null : (
      <>
        <div className="rx">
          <FormBlock fighter={bout.red} side="r" form={formOf(bout.red)} when={when} />
          <FormBlock fighter={bout.blue} side="b" form={formOf(bout.blue)} when={when} />
        </div>
        {rows.length > 0 ? (
          <MirrorTable
            rows={rows}
            redName={redLast}
            blueName={blueLast}
            column="Dato"
            label={`Comparativa física: ${bout.red.name} contra ${bout.blue.name}`}
          />
        ) : null}
        {anySquares ? (
          <p className="rx__foot">
            Últimos combates en la UFC{formCutoff ? ` antes del ${formCutoff}` : ""} · el más reciente, a la
            izquierda.<span className="rx__hov"> Pasa el ratón por un cuadro para ver rival y método.</span>
          </p>
        ) : null}
      </>
    );

  return (
    <li data-card-row={bout.fightId}>
      <CardRowShell
        head={head}
        info={info}
        panel={panel}
        label={`Cómo ${past ? "llegaban" : "llegan"} ${redLast} y ${blueLast}: sus últimos combates`}
      />
    </li>
  );
}

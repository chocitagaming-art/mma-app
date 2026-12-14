import Link from "next/link";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Pais } from "@/components/country-flag";
import { EventBoutDisclosure } from "@/components/event-bout-disclosure";
import { ROW_LAYOUTS } from "@/components/event-bout-row-layout";
import { tapeRows } from "@/components/evento/card-row";
import { PlateFace } from "@/components/plate-face";
import { cardPick, favoriteWord } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import { formatMethod, formatPercentage, formatRecord, formatWeightClass } from "@/lib/format";
import { toAmericanOdds } from "@/lib/odds";
import { cn } from "@/lib/utils";
import type { EventBout } from "@/lib/types";

// [n-27] «Título» and the two bonuses, in the plates of every other row of the
// card (.plate--gold, .plate--bono; evento.css makes them smaller in here).
function GoldPlate({
  kind,
  title,
  children,
}: {
  kind: "gold" | "bono";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <span title={title} className={`plate plate--${kind}`}>
      {children}
    </span>
  );
}

// showRanks: los badges de ranking usan el snapshot ACTUAL, así que solo
// tienen sentido en eventos futuros — en carteleras históricas el "#3" de hoy
// leería como el ranking que tenía el luchador al pelear, y sería falso.
// statsPanel (T3-A fase B): panel extra server-rendered (stats en vivo de
// /en-vivo) que se apila ENCIMA de la comparativa física dentro del mismo
// acordeón. Opcional y default off.
// headshotSize: "large" en la cartelera de /eventos/[id] y /ufc-hoy con la
// velada en directo; por defecto, la fila pequeña de las «Peleas canceladas»
// (ver ROW_LAYOUTS en event-bout-row-layout.ts y el mapa de
// src/lib/bout-row-callsites.test.ts).
// [n-27] Faces on the slanted plate (PlateFace) and the design's letters, like
// the rest of the card: the corner's colour in the live card, grey in the
// cancelled ones (the owner, 14-dic). The winner says GANA, the loser greys.
// The letters are .evd .bout__* in app/eventos/[id]/evento.css.
export function EventBoutRow({
  bout,
  showRanks = false,
  eventDate,
  statsPanel,
  panelDefaultOpen = false,
  headshotSize = "default",
}: {
  bout: EventBout;
  showRanks?: boolean;
  eventDate?: string | null;
  statsPanel?: React.ReactNode;
  panelDefaultOpen?: boolean;
  headshotSize?: "default" | "large";
}) {
  const layout = ROW_LAYOUTS[headshotSize];
  // i8: one verdict, the history's rule (lib/fight-result.ts). A draw or a no
  // contest has no winner: no GANA, no ring, and the centre says it in words.
  const outcome = boutOutcome({
    winnerId: bout.winnerId,
    method: bout.method,
    redId: bout.red.id,
    blueId: bout.blue.id,
  });
  const redWon = outcome === "red";
  const blueWon = outcome === "blue";
  const verdictLabel =
    outcome === "draw" ? "EMPATE" : outcome === "nc" ? "SIN RESULTADO" : null;

  const resultLine = bout.method
    ? [formatMethod(bout.method), bout.endRound ? `R${bout.endRound}` : null, bout.endTime]
        .filter(Boolean)
        .join(" · ")
    : null;

  // rotulo-casas: the bookmakers' favourite (cardPick, never the model). A
  // line that rounds to 50 % / 50 % names nobody, like #cuotas on the fight.
  const pick = cardPick(bout);

  // Cuotas americanas por esquina (FE8): solo con cuota decimal válida (> 1),
  // para no pintar el "—" de toAmericanOdds cuando no hay línea.
  const redAmerican =
    bout.oddsRed != null && bout.oddsRed > 1 ? toAmericanOdds(bout.oddsRed) : null;
  const blueAmerican =
    bout.oddsBlue != null && bout.oddsBlue > 1 ? toAmericanOdds(bout.oddsBlue) : null;

  // La fila sigue siendo un único <Link> al detalle del combate; el borde
  // inferior vive ahora en el contenedor (fila + panel desplegable, FE6).
  const row = (
    <Link
      href={`/fights/${bout.fightId}`}
      data-testid="bout-row"
      className={layout.row}
    >
      {/* Esquina roja. data-bout-corner: e2e/careo-fotos.spec.ts mide que su
          primer hijo (el headshot) empiece a la altura del de la azul. */}
      <div
        data-bout-corner="red"
        className={layout.redCorner}
      >
        <PlateFace
          name={bout.red.name}
          headshotUrl={bout.red.headshotUrl}
          division={bout.weightClass}
          corner={layout.cornerColour ? "red" : "none"}
          dim={blueWon}
          {...layout.photo}
          className={layout.headshot}
        />
        <div className={layout.text}>
          <p className={cn("bout__n flex items-center gap-1.5 truncate", blueWon && "bout__n--lose")}>
            <span className={layout.name}>{bout.red.name}</span>
            {showRanks && bout.red.rank != null ? (
              // Ranking actual de su división (FE2); 0 = campeón, estilo ufc.com.
              <span className="bout__r shrink-0">
                {bout.red.rank === 0 ? "C" : `#${bout.red.rank}`}
              </span>
            ) : null}
          </p>
          {/* Cada pieza (récord, cuota, GANA) puede bajar entera de línea pero
              nunca partirse: a 390 px salía «28-7-0 -» / «118 GANA», y un «-118»
              partido se lee como «+118» (15-oct, e2e/evento-columna.spec.ts).
              🪤 Entre pieza y pieza va un ESPACIO de verdad, no un margen: con
              nowrap y sin espacio la línea entera no salta nunca y pisa el «VS»
              o la foto azul (lo cazó la revisión del 15-oct). */}
          <p className="bout__s">
            {/* banderas (the owner, 6-dic, lifts F4): flag + country in Spanish, also
                on the phone, in the record's line (it does not take the name's width) */}
            <Pais nationality={bout.red.nationality} size="s" />{" "}
            <span className="whitespace-nowrap">
              {formatRecord(bout.red.wins, bout.red.losses, bout.red.draws)}
            </span>
            {redAmerican ? (
              <>
                {" "}
                <span className="whitespace-nowrap">{redAmerican}</span>
              </>
            ) : null}
            {redWon ? (
              <>
                {" "}
                <span className="whitespace-nowrap text-win">GANA</span>
              </>
            ) : null}
            {/* BE3: bono "Actuación de la Noche". Vive en la línea del récord:
                en la del nombre (flex + truncate) el chip central de favorito
                lo aplastaba a ~0px en pantallas de 375px. */}
            {bout.red.isPotn ? (
              <>
                {" "}
                <GoldPlate kind="bono" title="Actuación de la Noche">
                  POTN
                </GoldPlate>
              </>
            ) : null}
          </p>
        </div>
      </div>

      {/* Centro */}
      <div className={layout.centre}>
        <span className="lbl">VS</span>
        {bout.weightClass ? (
          <span className="lbl mt-1 hidden max-w-[9rem] truncate sm:block">
            {formatWeightClass(bout.weightClass).replace(/^Peso /, "")}
          </span>
        ) : null}
        {/* BE9b: pelea por el título, junto a la categoría (visible también en móvil). */}
        {bout.isTitleFight ? (
          <GoldPlate kind="gold" title="Pelea por el título">
            Título
          </GoldPlate>
        ) : null}
        {/* BE3: bono "Pelea de la Noche" (solo llega relleno en eventos pasados). */}
        {bout.isFotn ? (
          <GoldPlate kind="bono" title="Pelea de la Noche">
            FOTN
          </GoldPlate>
        ) : null}
        {/* Resultado (método · round · tiempo): lo más destacado de la fila en
            una cartelera pasada. Negrita + color de primer plano y en UNA sola
            línea (whitespace-nowrap, sin el truncate que cortaba el "5:00").
            Sigue oculto en móvil (hidden sm:block) para no comerle el ancho a
            los nombres — decisión responsive de F4. */}
        {resultLine ? (
          <span className="bout__m mt-1 hidden whitespace-nowrap sm:block">
            {resultLine}
          </span>
        ) : null}
        {/* i8: visible on phones too (it is the result, not decoration). It may
            break into two lines there so it never squeezes the names. */}
        {verdictLabel ? (
          <span className="bout__m mt-1 max-w-[4.5rem] sm:max-w-none sm:whitespace-nowrap">
            {verdictLabel}
          </span>
        ) : null}
        {pick.kind !== "none" ? (
          // hidden sm:inline-flex (revisión adversarial): a 390px este chip
          // comprimía las esquinas hasta dejar los NOMBRES a 0px de ancho —
          // en móvil ganan los nombres, como ya hacen categoría y resultado.
          // It says «Favorito», like the other rows of the card: a bare «EVLOEV
          // 71%» right under the result read as the winner. One line, so the
          // row keeps its height.
          <span
            className="bout__fav mt-1 hidden max-w-[11.5rem] items-center gap-1 sm:inline-flex"
            title={
              pick.kind === "fav"
                ? `Favorito de las casas: ${pick.name} · cuota ${pick.odds.toFixed(2)}`
                : "Favorito de las casas: ninguno, cuotas igualadas"
            }
          >
            {pick.kind === "fav" ? (
              <span className="shrink-0">
                {favoriteWord(bout) === "favorita" ? "Favorita" : "Favorito"}
              </span>
            ) : null}
            <span className="truncate">
              {pick.kind === "fav" ? displayLastName(pick.name) || pick.name : "Igualada"}
            </span>
            <span className="shrink-0">
              {formatPercentage((pick.kind === "fav" ? pick.pct : 50) / 100)}
            </span>
          </span>
        ) : null}
      </div>

      {/* Esquina azul */}
      <div
        data-bout-corner="blue"
        className={layout.blueCorner}
      >
        <PlateFace
          name={bout.blue.name}
          headshotUrl={bout.blue.headshotUrl}
          division={bout.weightClass}
          corner={layout.cornerColour ? "blue" : "none"}
          dim={redWon}
          {...layout.photo}
          className={layout.headshot}
        />
        <div className={layout.text}>
          <p className={cn("bout__n flex flex-row-reverse items-center gap-1.5 truncate", redWon && "bout__n--lose")}>
            <span className={layout.name}>{bout.blue.name}</span>
            {showRanks && bout.blue.rank != null ? (
              // flex-row-reverse: el badge queda a la IZQUIERDA del nombre (espejo de la roja).
              <span className="bout__r shrink-0">
                {bout.blue.rank === 0 ? "C" : `#${bout.blue.rank}`}
              </span>
            ) : null}
          </p>
          <p className="bout__s">
            {/* BE3: bono "Actuación de la Noche" en la línea del récord
                (espejo de la roja: el badge queda hacia el centro). */}
            {bout.blue.isPotn ? (
              <>
                <GoldPlate kind="bono" title="Actuación de la Noche">
                  POTN
                </GoldPlate>{" "}
              </>
            ) : null}
            {blueWon ? (
              <>
                <span className="whitespace-nowrap text-win">GANA</span>{" "}
              </>
            ) : null}
            {blueAmerican ? (
              <>
                <span className="whitespace-nowrap">{blueAmerican}</span>{" "}
              </>
            ) : null}
            <span className="whitespace-nowrap">
              {formatRecord(bout.blue.wins, bout.blue.losses, bout.blue.draws)}
            </span>{" "}
            <Pais nationality={bout.blue.nationality} size="s" />
          </p>
        </div>
      </div>
    </Link>
  );

  // Sin datos físicos en ninguna esquina no hay comparativa que desplegar
  // (salvo que /en-vivo aporte un panel de stats: entonces sí hay acordeón).
  const tape = tapeRows(bout, eventDate ?? null);
  const tapePanel =
    tape.length > 0 ? (
      // The wrapper below already draws the line at the foot.
      <div className="frx border-b-0">
        <MirrorTable
          rows={tape}
          redName={displayLastName(bout.red.name) || bout.red.name}
          blueName={displayLastName(bout.blue.name) || bout.blue.name}
          column="Dato"
          label={`Comparativa física: ${bout.red.name} contra ${bout.blue.name}`}
        />
      </div>
    ) : null;

  if (!tapePanel && !statsPanel) {
    return <div className="border-b border-border last:border-b-0">{row}</div>;
  }

  return (
    <EventBoutDisclosure
      row={row}
      defaultOpen={panelDefaultOpen}
      toggleLabel={statsPanel ? "Ver estadísticas y comparativa" : undefined}
      panel={
        <>
          {statsPanel}
          {tapePanel}
        </>
      }
    />
  );
}

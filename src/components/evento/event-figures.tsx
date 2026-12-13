import { Fragment, type CSSProperties, type ReactNode } from "react";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Titular } from "@/components/broadcast/titular";
import { Cartel } from "@/components/cartel";
import { nightTitle, type MainFigures, type NightFigures } from "@/lib/event-figures";
import { displayLastName } from "@/lib/fight-headline";

// The gap under a past event's headline (t1/estelar-cifras, mock-up A of
// 6-dic-2026): «El estelar, en cifras» and «La noche, en 4 cifras». Drawn from
// the system's pieces: the secondary headline (.titular--b), the mirrored rows
// (.mir, red left and blue right with their squares) and the «Gana» plate.
// What to say comes from lib/event-figures.ts; here only how it looks.

const GANA = <span className="plate plate--tally ecf__gana">Gana</span>;

/**
 * «1.er» with its letters raised (1.<sup>er</sup>), as the mock-up and the RAE
 * write it. lib/event-figures.ts keeps plain strings (its tests and the aria
 * read them whole); only the drawing raises the letters. «2.º» already carries
 * its raised «º».
 */
export function raiseOrdinals(text: string): ReactNode {
  const parts = text.split(/(\d\.)er\b/u);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <Fragment key={i}>
        {part}
        <sup>er</sup>
      </Fragment>
    ) : (
      part
    ),
  );
}

export function MainFightFiguresPanel({ figures }: { figures: MainFigures }) {
  const { headline, redName, blueName, winnerCorner, scorecards } = figures;
  return (
    <section className="ecf" aria-labelledby="ecf-t" data-estelar-cifras={figures.source}>
      <h2 className="lbl ecf__k" id="ecf-t">
        El estelar, en cifras
      </h2>
      <Titular secondary lede={figures.lede ? raiseOrdinals(figures.lede) : undefined} className="ecf__t">
        {headline.pre}
        {headline.figure ? <b>{headline.figure}</b> : null}
        {headline.post}
      </Titular>
      <MirrorTable
        rows={figures.rows}
        redName={
          <>
            {redName}
            {winnerCorner === "red" ? GANA : null}
          </>
        }
        blueName={
          <>
            {winnerCorner === "blue" ? GANA : null}
            {blueName}
          </>
        }
        column={<span className="sr">Dato</span>}
        label={`El estelar, en cifras: ${redName} a la izquierda, ${blueName} a la derecha`}
      />
      {scorecards ? (
        <p className="ecf__cards">
          <span className="lbl">Tarjetas de los jueces</span>
          {scorecards.kind === "cards" ? (
            scorecards.cards.map((card, i) => (
              <span className="ecf__card" key={`${card.judgeName}-${i}`}>
                <b>
                  {card.redScore} : {card.blueScore}
                </b>
                <small>{displayLastName(card.judgeName) || card.judgeName}</small>
              </span>
            ))
          ) : (
            <>
              {[0, 1, 2].map((i) => (
                <span className="ecf__card ecf__card--empty" key={i} aria-hidden="true">
                  — : —
                </span>
              ))}
              <span className="ecf__note">Salen cuando la UFC las publique.</span>
            </>
          )}
        </p>
      ) : null}
    </section>
  );
}

export function NightFiguresPanel({ figures }: { figures: NightFigures }) {
  return (
    // --ncf-n: as many columns as boxes when the night runs across the page
    // (A3, from 1248 px); narrower, or under the headline when there are no
    // main-event figures, evento.css keeps it 2 × 2.
    <section
      className="ncf"
      aria-labelledby="ncf-t"
      data-noche-cifras={figures.boxes.length}
      style={{ "--ncf-n": figures.boxes.length } as CSSProperties}
    >
      <h2 className="lbl ncf__k" id="ncf-t">
        {nightTitle(figures.boxes.length)}
      </h2>
      <ul className="ncf__grid">
        {figures.boxes.map((box) => (
          <li className={box.who ? "ncf__box ncf__box--who afiche-caja" : "ncf__box"} key={box.key} data-cifra={box.key}>
            <b className="ncf__n">{box.figure}</b>
            {box.split ? (
              <span className="ncf__bar" aria-hidden="true">
                {box.split.ko > 0 ? <i className="ko" style={{ flexGrow: box.split.ko }} /> : null}
                {box.split.sub > 0 ? <i className="sub" style={{ flexGrow: box.split.sub }} /> : null}
                {box.split.dec > 0 ? <i className="dec" style={{ flexGrow: box.split.dec }} /> : null}
              </span>
            ) : null}
            <p className="ncf__t">
              <span className="ncf__long">
                {box.lead ? <b>{box.lead}</b> : null}
                {box.lead ? " " : null}
                {raiseOrdinals(box.text)}
              </span>
              <span className="ncf__short">{raiseOrdinals(box.short)}</span>
            </p>
            {box.who ? <Cartel {...box.who} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { CSSProperties } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { dominantMethod, type WinMethod } from "@/lib/como-gana";
import { finishHeadline } from "@/lib/ficha-view";
import { bucketWinMethod, countCareerFinishes, resolveFinishHighlights } from "@/lib/fighter-highlights";
import type { FighterHistoryItem } from "@/lib/types";

import { widthVar, type FichaDetail, type FichaFighter } from "./comun";

// 4 · How he wins: CAREER against UFC only, labelled (i7). Styles: ficha.css
// and ficha-ac-como-gana.css.
//
// d-7 «A + C» (T4): the drawing of option C, the owner's choice. A bare
// headline (FocoCifra `bare`: no plate and no rule, crítica A7) with its figure
// in red, and ONE method in red in both bars and in the legend: the one he wins
// by most over his CAREER (D4, crítica A8, lib/como-gana.ts), the same as the
// headline's. The rest: KO ink, submission grey hatch, decision hollow, others
// dashed. No reliable career breakdown → no headline and no red at all.

type WinSegment = { kind: "ko" | "sub" | "dec" | "oth"; value: number; text: string };
type CareerBreakdown = { ko: number; sub: number; dec: number; oth: number };

const othersWord = (count: number) => (count === 1 ? "otra" : "otras");
const winsLabel = (count: number) => `${count} ${count === 1 ? "victoria" : "victorias"}`;

/**
 * The career by method. ufc.com only gives the KO and the submissions; the rest
 * is NOT all decisions (a disqualification is neither), so the decisions are the
 * ones the fights themselves record and what is left over is «otras». More
 * decisions on record than room for them → the stored KO or submissions count
 * too many: null, like every other impossible of resolveFinishHighlights.
 */
function careerByMethod(
  finish: ReturnType<typeof resolveFinishHighlights>,
  wins: number,
  fullHistory: FighterHistoryItem[],
  ufcDecisions: number,
): CareerBreakdown | null {
  if (finish.winsByKo == null || finish.winsBySubmission == null || wins <= 0) return null;
  const rest = wins - finish.winsByKo - finish.winsBySubmission;
  const recorded = fullHistory.filter(
    (fight) => fight.result === "win" && bucketWinMethod(fight.method) === "decision",
  ).length;
  const dec = Math.max(recorded, ufcDecisions);
  if (dec > rest) return null;
  return { ko: finish.winsByKo, sub: finish.winsBySubmission, dec, oth: rest - dec };
}

/** The method he wins by most, only when no «otras» could change the answer. */
function certainDominant({ ko, sub, dec, oth }: CareerBreakdown): WinMethod | null {
  const top = dominantMethod({ ko, sub, dec: dec + oth });
  return top === "dec" && dec <= Math.max(ko, sub) ? null : top;
}

/** The method after a bar's figure. «/TKO» is a word of its own: it is the first to go. */
const METHOD_WORDS: Record<string, string[]> = { "KO/TKO": ["KO", "/TKO"] };

/** One bar of «Cómo gana»: the dominant method red (seg--top); otherwise ink =
 *  KO, hatched = submission, hollow = decision, dashed = others. The figure
 *  always fits; a method word with no room goes whole, never cut (ficha.css
 *  .seg): the legend and the bar's accessible name still say it. */
function WinBar({
  label,
  segments,
  dominant,
}: {
  label: string;
  segments: WinSegment[];
  dominant: WinMethod | null;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const shown = segments.filter((segment) => segment.value > 0);
  const spoken = segments.filter((segment) => segment.value > 0 || segment.kind !== "oth");
  return (
    <div
      className="wbar__bar"
      role="img"
      aria-label={`${label}: ${spoken.map((segment) => `${segment.value} ${segment.text}`).join(", ")}`}
    >
      {shown.map((segment) => (
        <span
          key={segment.kind}
          className={`seg seg--${segment.kind}${segment.kind === dominant ? " seg--top" : ""}`}
          style={
            {
              ...widthVar(`${((segment.value / total) * 100).toFixed(2)}%`),
              "--digits": String(segment.value).length,
            } as CSSProperties
          }
        >
          <b>
            <span>{segment.value}</span>{" "}
            {(METHOD_WORDS[segment.text] ?? [segment.text]).map((word) => (
              <span key={word}>{word}</span>
            ))}
          </b>
        </span>
      ))}
    </div>
  );
}

export function ComoGanaSection({
  fighter,
  fullHistory,
  winMethods,
}: {
  fighter: FichaFighter;
  /** The whole career, UFC and ESPN: the finishes are counted on it. */
  fullHistory: FighterHistoryItem[];
  winMethods: FichaDetail["winMethods"];
}) {
  // i7 «ficha honesta»: the CAREER figures, null when unknown or impossible.
  const finish = resolveFinishHighlights(
    {
      winsByKo: fighter.winsByKo,
      winsBySubmission: fighter.winsBySubmission,
      firstRoundFinishes: fighter.firstRoundFinishes,
    },
    countCareerFinishes(fullHistory),
    fighter.wins,
  );
  const careerBreakdown = careerByMethod(finish, fighter.wins, fullHistory, winMethods.decision);
  // D4: computed ONCE from the career figures; the headline names the same method.
  const dominant = careerBreakdown ? certainDominant(careerBreakdown) : null;
  const headline = dominant ? finishHeadline(finish, fighter.wins) : null;
  // finishHeadline counts everything left over as decisions: here, only the real ones.
  const finishTitle =
    headline && dominant === "dec" && careerBreakdown && careerBreakdown.oth > 0
      ? { ...headline, figure: careerBreakdown.dec }
      : headline;
  const careerOthers = careerBreakdown !== null && careerBreakdown.oth > 0;
  const finishes = careerBreakdown ? careerBreakdown.ko + careerBreakdown.sub : 0;
  const legendClass = (method: WinMethod) => (method === dominant ? "is-top" : undefined);
  // «22 de sus 37 victorias,» / «por sumisión»: the mock-up's two lines.
  const comma = finishTitle ? finishTitle.text.lastIndexOf(", ") : -1;

  return (
    <section className="band band--2" aria-labelledby="w-t">
      <div className="wrap">
        <Rotulo
          id="w-t"
          title="Cómo gana"
          meta={
            <>
              Victorias por método · <b>carrera</b> frente a <b>solo UFC</b>
            </>
          }
        />
        {finishTitle ? (
          <FocoCifra
            bare
            tone="key"
            className="wins-t"
            figure={finishTitle.figure}
            title={
              <>
                {" "}
                {comma > 0 ? (
                  <>
                    {finishTitle.text.slice(0, comma + 1)}
                    <br />
                    {finishTitle.text.slice(comma + 2)}
                  </>
                ) : (
                  finishTitle.text
                )}
                {finishTitle.tail ? `. ${finishTitle.tail}` : ""}
              </>
            }
          />
        ) : null}
        {careerBreakdown || winMethods.total > 0 || fighter.wins > 0 ? (
          <div className="wins" data-dominant={dominant ?? undefined}>
            <div>
              {careerBreakdown ? (
                <div className="wbar" data-testid="wins-career">
                  <h3 className="sub">
                    Carrera <small>{winsLabel(fighter.wins)}</small>
                  </h3>
                  <WinBar
                    label="Carrera"
                    dominant={dominant}
                    segments={[
                      { kind: "ko", value: careerBreakdown.ko, text: "KO" },
                      { kind: "sub", value: careerBreakdown.sub, text: "sum." },
                      { kind: "dec", value: careerBreakdown.dec, text: "dec." },
                      { kind: "oth", value: careerBreakdown.oth, text: othersWord(careerBreakdown.oth) },
                    ]}
                  />
                </div>
              ) : (
                <p className="empty" data-testid="wins-career-unknown">
                  {fighter.wins === 1
                    ? "Sin desglose fiable de su victoria de carrera: preferimos no inventar ceros."
                    : `Sin desglose fiable de sus ${fighter.wins} victorias de carrera: preferimos no inventar ceros.`}
                </p>
              )}
              {winMethods.total > 0 ? (
                <div className="wbar" data-testid="wins-ufc">
                  <h3 className="sub">
                    Solo UFC <small>{winsLabel(winMethods.total)}</small>
                  </h3>
                  <WinBar
                    label="Solo UFC"
                    dominant={dominant}
                    segments={[
                      { kind: "ko", value: winMethods.koTko, text: "KO/TKO" },
                      { kind: "sub", value: winMethods.submission, text: "sum." },
                      { kind: "dec", value: winMethods.decision, text: "dec." },
                      { kind: "oth", value: winMethods.other, text: othersWord(winMethods.other) },
                    ]}
                  />
                </div>
              ) : null}
              {careerBreakdown || winMethods.total > 0 ? (
                <div className="wbar__legend">
                  <span className={legendClass("ko")}>
                    <i className="k"></i>KO / TKO
                  </span>
                  <span className={legendClass("sub")}>
                    <i className="s"></i>Sumisión
                  </span>
                  <span className={legendClass("dec")}>
                    <i className="d"></i>Decisión
                  </span>
                  {careerOthers || winMethods.other > 0 ? (
                    <span>
                      <i className="o"></i>
                      {careerOthers ? "Otras o sin clasificar" : "Otras (descalificación…)"}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {careerOthers ? (
                <p className="note">
                  Otras: descalificaciones y victorias de su carrera cuyo método no consta en el historial.
                </p>
              ) : null}
            </div>
            <div className="fact" data-testid="first-round">
              {finish.firstRoundFinishes != null ? (
                <>
                  <span className="num num-l">{finish.firstRoundFinishes}</span>
                  <p>
                    <b>
                      {finish.firstRoundFinishes === 1 ? "finalización" : "finalizaciones"} en el primer asalto
                    </b>{" "}
                    en su carrera profesional
                    {finishes > 1
                      ? `, de sus ${finishes} finalizaciones`
                      : finishes === 1
                        ? finish.firstRoundFinishes === 1
                          ? ", la única que tiene"
                          : ", de una sola en total"
                        : ""}
                    .
                  </p>
                </>
              ) : (
                <p>
                  <b>Finalizaciones en el primer asalto:</b> sin dato fiable de su carrera.
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="empty">Aún no tiene victorias registradas.</p>
        )}
      </div>
    </section>
  );
}

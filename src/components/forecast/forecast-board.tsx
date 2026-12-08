import type { CSSProperties, ReactNode } from "react";

import { Plate } from "@/components/broadcast/plate";
import { Titular } from "@/components/broadcast/titular";
import { TIER_PLATE } from "@/components/forecast/tier-plate";
import { splitPercents } from "@/components/broadcast/split-bar";
import { displayLastName } from "@/lib/fight-headline";
import { boardTier, howItEnds, needleX, plainFactors, type BoardHeadline } from "@/lib/forecast-board";
import type { ConfidenceTier } from "@/lib/forecasts";
import type { MethodPrediction, PredictionFeature } from "@/lib/prediction";
import { PRO_GATE_ENABLED } from "@/lib/pro";

import "./forecast-board.css";

// [pc-pronostico] The forecast «tablero» of maqueta A (opcion-a.html, hueco 3,
// chosen by the owner on 8-dic-2026): ONE red|blue bar with the model's white
// needle and the odds' grey one, a verdict plate (Acertó / Falló, or «Se sabrá
// tras el combate»), and under it who the model picks, its confidence tier (the one
// of «Pronósticos de la velada») and the odds in words. «Lo que más pesó» and
// «Cómo acaba» (WhatWeighed, HowItEnds) replace ShapBarsChart and MethodBars.
// No hooks: the fight page's client band and /enfrentamiento draw it alike.
// What is Pro stays where it was (<ProOnly> in the callers); the board itself
// only hides the model's figure when the switch is on, since what crossed to
// the browser then is the trimmed 1 / 0 (frozenModelForClient).

export type BoardModel = { redProbability: number; blueProbability: number; lowConfidence: boolean };
export type BoardVerdict = "pending" | "hit" | "miss" | "none";

const lastOf = (name: string) => displayLastName(name) || name;

function shareOf(m: BoardModel): number {
  const total = m.redProbability + m.blueProbability;
  return total > 0 ? m.redProbability / total : 0.5;
}

/** Which way a needle's tag hangs, so two tags never sit on each other. */
function hang(x: number, other: number | null): "l" | "r" | "c" {
  if (other != null && Math.abs(x - other) < 30) return x <= other ? "l" : "r";
  if (x < 22) return "r";
  if (x > 78) return "l";
  return "c";
}

const TIER_BARS: Record<ConfidenceTier, number> = { pareja: 1, media: 2, alta: 3 };
const TIER_WORDS: Record<ConfidenceTier, { pick: string; line: string }> = {
  pareja: { pick: "por un pelo", line: "Casi a cara o cruz: ninguno se escapa." },
  media: { pick: "con ventaja", line: "Uno parte por delante, pero sin margen para fiarse." },
  alta: { pick: "con claridad", line: "Un favorito claro, como el de las casas en una noche normal." },
};

function Check() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m4.5 12.5 5 5 10-11" />
    </svg>
  );
}
function Cross() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function VerdictPlate({ verdict }: { verdict: BoardVerdict }) {
  if (verdict === "none") return null;
  // Finding 7 (8-dic-2026): not «el domingo», a Saturday-afternoon card is settled that day.
  if (verdict === "pending") return <Plate variant="dim">Se sabrá tras el combate</Plate>;
  return verdict === "hit" ? (
    <span className="plate fb-verdict fb-verdict--ok">
      <Check />
      Acertó
    </span>
  ) : (
    <span className="plate fb-verdict fb-verdict--ko">
      <Cross />
      Falló
    </span>
  );
}

/** The titular-frase over the board: the marked word in red (<b>). */
export function BoardTitular({ headline, lede }: { headline: BoardHeadline; lede?: ReactNode }) {
  const { text, mark } = headline;
  const at = mark ? text.indexOf(mark) : -1;
  return (
    <Titular secondary lede={lede}>
      {at < 0 || !mark ? (
        text
      ) : (
        <>
          {text.slice(0, at)}
          <b>{mark}</b>
          {text.slice(at + mark.length)}
        </>
      )}
    </Titular>
  );
}

const LEDE_TIER: Record<ConfidenceTier, string> = {
  pareja: ", pero por muy poco: para él es casi a cara o cruz.",
  media: ", con ventaja pero sin margen para fiarse.",
  alta: " con claridad.",
};

/** The small line under the titular-frase: the odds' favourite, then the model's pick (or, after it, who won). */
export function BoardLede({
  redName,
  blueName,
  model,
  casasRed,
  winner,
  proEnabled = PRO_GATE_ENABLED,
}: {
  redName: string;
  blueName: string;
  model: BoardModel | null;
  casasRed: number | null;
  winner: "red" | "blue" | null;
  proEnabled?: boolean;
}) {
  const name = (c: "red" | "blue") => lastOf(c === "red" ? redName : blueName);
  const pickOf = (p: number) => (p > 0.5 ? "red" : p < 0.5 ? "blue" : null);
  const mPick = model ? pickOf(shareOf(model)) : null;
  const cPick = casasRed == null ? null : pickOf(casasRed);
  if (winner) {
    // The titular-frase already says who won: here, only who each had picked.
    return (
      <>
        {mPick || cPick ? (
          <>
            Antes del combate,{" "}
            {mPick ? (
              <>
                el modelo elegía a <b>{name(mPick)}</b>
              </>
            ) : null}
            {mPick && cPick ? " y " : null}
            {cPick ? (
              <>
                las casas, a <b>{name(cPick)}</b>
              </>
            ) : null}
            .
          </>
        ) : null}
      </>
    );
  }
  const tier = model ? boardTier(model, proEnabled) : null;
  return (
    <>
      {casasRed == null ? null : cPick ? (
        <>
          Las casas ven favorito a <b>{name(cPick)}</b> ({splitPercents(cPick === "red" ? casasRed : 1 - casasRed).red} %).
        </>
      ) : (
        "Las casas los dan a la par."
      )}
      {model ? (
        <>
          {casasRed == null ? null : " "}
          {model.lowConfidence ? (
            "El modelo tiene pocos datos de uno de los dos: su cifra es solo una referencia."
          ) : !mPick ? (
            "El modelo los ve a la par."
          ) : proEnabled || !tier ? (
            <>
              El modelo elige a <b>{name(mPick)}</b>.
            </>
          ) : (
            <>
              El modelo se inclina por <b>{name(mPick)}</b>
              {LEDE_TIER[tier]}
            </>
          )}
        </>
      ) : null}
    </>
  );
}

export function ForecastBoard({
  redName,
  blueName,
  model,
  casasRed,
  casasAside,
  verdict,
  modelNote,
  proEnabled = PRO_GATE_ENABLED,
  children,
}: {
  redName: string;
  blueName: string;
  /** The model's reading, or null when there is no figure yet. */
  model: BoardModel | null;
  /** The odds' share for red (no margin), or null without odds. */
  casasRed: number | null;
  /** Where the odds come from («sin margen», «al guardarla · sin margen»…). */
  casasAside?: ReactNode;
  verdict: BoardVerdict;
  /** What the model column says when there is no figure. */
  modelNote?: ReactNode;
  proEnabled?: boolean;
  /** Extra lines inside the board, under the readings. */
  children?: ReactNode;
}) {
  const red = lastOf(redName);
  const blue = lastOf(blueName);
  const mShare = model ? shareOf(model) : null;
  const mPick = mShare == null ? null : mShare > 0.5 ? "red" : mShare < 0.5 ? "blue" : null;
  const mPct = mShare == null ? null : splitPercents(mShare);
  const cPct = casasRed == null ? null : splitPercents(casasRed);
  const cPick = casasRed == null ? null : casasRed > 0.5 ? "red" : casasRed < 0.5 ? "blue" : null;
  const tier = model ? boardTier(model, proEnabled) : null;

  // Positions: the trimmed figure (Pro on) has none, its tag sits on the midline.
  const mx = mShare == null ? null : proEnabled ? 50 : needleX(mShare);
  const cx = casasRed == null ? null : needleX(casasRed);

  const label = [
    mPct == null
      ? null
      : proEnabled
        ? mPick
          ? `El modelo elige a ${mPick === "red" ? redName : blueName}`
          : "El modelo los ve a la par"
        : `El modelo da a ${redName} un ${mPct.red} % y a ${blueName} un ${mPct.blue} %`,
    cPct == null ? null : `Las casas de apuestas dan a ${redName} un ${cPct.red} % y a ${blueName} un ${cPct.blue} %`,
  ]
    .filter(Boolean)
    .join(". ");

  const pickName = (c: "red" | "blue" | null) => (c === "red" ? red : c === "blue" ? blue : "A la par");

  return (
    <div className="fb" data-forecast-board>
      <div className="fb__top">
        <div className="fb__f fb__f--r">
          <span className="lbl">Esquina roja</span>
          <span className="fb__n">{red}</span>
        </div>
        <div className="fb__verdict">
          <VerdictPlate verdict={verdict} />
        </div>
        <div className="fb__f fb__f--b">
          <span className="lbl">Esquina azul</span>
          <span className="fb__n">{blue}</span>
        </div>
      </div>

      <div className="fb-meter" role="img" aria-label={label} data-forecast-meter>
        <div className="fb-meter__bar" aria-hidden="true"></div>
        <div className="fb-meter__ticks" aria-hidden="true"></div>
        <div className="fb-meter__mid" aria-hidden="true"></div>
        {cx != null && cPct ? (
          <div
            className={`fb-needle fb-needle--casas fb-needle--${hang(cx, mx)}`}
            style={{ "--x": `${Math.round(cx * 10) / 10}%` } as CSSProperties}
            aria-hidden="true"
          >
            <span className="fb-needle__tag">
              <span className="fb-full">Casas · {pickName(cPick)}</span>
              <span className="fb-short">Casas</span>{" "}
              <span className="num">{cPick === "blue" ? cPct.blue : cPct.red} %</span>
            </span>
            <span className="fb-needle__line"></span>
          </div>
        ) : null}
        {mx != null && mPct ? (
          <div
            className={`fb-needle fb-needle--modelo${proEnabled ? " fb-needle--free" : ""} fb-needle--${proEnabled ? "c" : hang(mx, cx)}`}
            style={{ "--x": `${Math.round(mx * 10) / 10}%` } as CSSProperties}
            aria-hidden="true"
          >
            <span className="fb-needle__tag">
              <span className="fb-full">Modelo · {pickName(mPick)}</span>
              <span className="fb-short">Modelo</span>
              {proEnabled ? null : (
                <>
                  {" "}
                  <span className="num">{mPick === "blue" ? mPct.blue : mPct.red} %</span>
                </>
              )}
            </span>
            {proEnabled ? null : <span className="fb-needle__line"></span>}
          </div>
        ) : null}
      </div>
      <div className="fb-meter__scale" aria-hidden="true">
        <span>← Más para {red}</span>
        <span>Mitad · 50 %</span>
        <span>Más para {blue} →</span>
      </div>
      <p className="fb-meter__legend" aria-hidden="true">
        {cPct ? (
          <span>
            <i className="fb-key fb-key--casas"></i>
            <span>
              Casas: <b>{cPick ? `${pickName(cPick)}, ${cPick === "blue" ? cPct.blue : cPct.red} %` : "a la par"}</b>
            </span>
          </span>
        ) : null}
        {mPct ? (
          <span>
            <i className="fb-key fb-key--modelo"></i>
            <span>
              Modelo: <b>{pickName(mPick)}</b>
              {proEnabled || !mPick ? null : <b>, {mPick === "blue" ? mPct.blue : mPct.red} %</b>}
            </span>
          </span>
        ) : null}
      </p>

      <div className="fb__read">
        <div>
          <span className="lbl">A quién elige el modelo</span>
          {model ? (
            <p>
              <b>{pickName(mPick)}</b>
              {model.lowConfidence ? ", con pocos datos" : tier && mPick ? `, ${TIER_WORDS[tier].pick}` : ""}.
            </p>
          ) : (
            <p>{modelNote ?? "Aún sin cifra del modelo."}</p>
          )}
        </div>
        {tier ? (
          <div>
            <span className="lbl">Confianza</span>
            <div className="fb-conf">
              <span className="fb-conf__bars" aria-hidden="true">
                {[1, 2, 3].map((i) => (
                  <i key={i} className={i <= TIER_BARS[tier] ? "on" : undefined}></i>
                ))}
              </span>
              <Plate variant={TIER_PLATE[tier].variant}>{TIER_PLATE[tier].short}</Plate>
            </div>
            <p>{TIER_WORDS[tier].line}</p>
          </div>
        ) : null}
        {cPct ? (
          <div>
            <span className="lbl">Las casas</span>
            <p>
              {cPick ? (
                <>
                  Favorito <b>{pickName(cPick)}</b>: {cPick === "blue" ? cPct.blue : cPct.red} % contra{" "}
                  {cPick === "blue" ? cPct.red : cPct.blue} %.
                </>
              ) : (
                <>A la par: 50 % cada uno.</>
              )}{" "}
              Es lo que paga el mercado, no el modelo{casasAside ? <> ({casasAside})</> : null}.
            </p>
          </div>
        ) : null}
      </div>
      {children ? <div className="fb__more">{children}</div> : null}
    </div>
  );
}

/** «Lo que más pesó»: the model's first factors in plain words (instead of ShapBarsChart). */
export function WhatWeighed({
  features,
  redName,
  blueName,
}: {
  features: PredictionFeature[];
  redName: string;
  blueName: string;
}) {
  const rows = plainFactors(features, redName, blueName);
  if (rows.length === 0) return null;
  return (
    <div className="fb-why">
      <h3 className="fb-sub">Lo que más pesó</h3>
      <ol className="fb-fac">
        {rows.map((r, i) => (
          <li key={r.name}>
            <span className="fb-fac__i" aria-hidden="true">
              {i + 1}
            </span>
            <span className="fb-fac__h">
              {r.label}{" "}
              <span className={r.side === "red" ? "fb-fac__w fb-fac__w--r" : "fb-fac__w fb-fac__w--b"}>
                A favor de {r.who}
              </span>
            </span>
            <span className="fb-tug" aria-hidden="true">
              <i className={r.side === "red" ? "fb-tug__r" : "fb-tug__b"} style={{ width: `${Math.round(r.pull * 5) / 10}%` }}></i>
            </span>
            {r.sentence ? <p>{r.sentence}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** «Cómo acaba»: three big plates KO / Sumisión / Decisión (instead of MethodBars). */
export function HowItEnds({ method, note }: { method: MethodPrediction | null | undefined; note?: ReactNode }) {
  const plates = howItEnds(method);
  if (!plates) return null;
  const described = plates.map((p) => `${p.label} ${p.pct} %`).join(", ");
  return (
    <div className="fb-how-w">
      <h3 className="fb-sub">Cómo acaba</h3>
      <div className="fb-how" role="img" aria-label={`Cómo acaba, según el modelo: ${described}`}>
        {plates.map((p) => (
          <div key={p.method} className={p.top ? "fb-how__p fb-how__p--top" : "fb-how__p"}>
            <span className="num">
              {p.pct}
              <small> %</small>
            </span>
            <span className="lbl">{p.label}</span>
            <span className="fb-how__bar">
              <i style={{ width: `${p.pct}%` }}></i>
            </span>
          </div>
        ))}
      </div>
      <p className="fb-how__note">{note ?? "El modelo dice cómo acaba la pelea, no quién gana con cada final."}</p>
    </div>
  );
}

/** «Lo que más pesó» and «Cómo acaba» side by side (one column on the phone). */
export function BoardWhy({ children }: { children: ReactNode }) {
  return <div className="fb-prow">{children}</div>;
}

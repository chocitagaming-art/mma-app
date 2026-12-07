import Link from "next/link";

import { Plate } from "@/components/broadcast/plate";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { ProOnly } from "@/components/pro-only";
import { featureLabel } from "@/components/matchup/helpers";
import { displayLastName } from "@/lib/fight-headline";
import {
  FORECAST_LABEL,
  forecastHeadline,
  TIER_ALTA_MIN,
  TIER_MEDIA_MIN,
  type ConfidenceTier,
  type ForecastBlock,
  type ForecastLine,
  type ForecastRow,
  type Verdict,
} from "@/lib/forecasts";
import type { EventBout, EventBoutFighter } from "@/lib/types";
import { formatWeightClass } from "@/lib/format";

// [p-2] [p-5] «Pronósticos de la velada» (final/ideas-next-fight/
// pronosticos-v2.html, approved 28-nov-2026): per fight, the main pick (ours,
// or the model when only the model was frozen) with its tier, the phrase of
// the why when one was written, and under it, in small letter, the bookmakers
// (and the model when the main pick is ours) with «≠ otro favorito» where they
// back the other corner. Never a red fill (DESIGN rule 3): the tiers are a
// full plate, a grey one and an outline. Data: lib/forecasts.ts.

const TIER_PLATE: Record<ConfidenceTier, { variant?: "dim" | "line"; label: string }> = {
  alta: { label: "Confianza alta" },
  media: { variant: "dim", label: "Confianza media" },
  pareja: { variant: "line", label: "Pareja" },
};

function lastName(f: EventBoutFighter): string {
  return displayLastName(f.name) || f.name;
}

/** The fighter a line backs, or null when it is «a la par». */
function backed(bout: EventBout, line: ForecastLine): EventBoutFighter | null {
  return line.corner === "red" ? bout.red : line.corner === "blue" ? bout.blue : null;
}

function pickText(bout: EventBout, line: ForecastLine): string {
  const who = backed(bout, line);
  return who ? `${lastName(who)} ${line.pct} %` : "A la par";
}

function Face({ fighter, bout, side, fav }: { fighter: EventBoutFighter; bout: EventBout; side: "r" | "b"; fav: boolean }) {
  return (
    <span className={`pvf pvf--${side}${fav ? " pvf--fav" : ""}`} aria-hidden="true">
      <FighterHeadshot
        name={fighter.name}
        headshotUrl={fighter.headshotUrl}
        division={bout.weightClass}
        size="sm"
        sizes="64px"
        quality="base"
      />
    </span>
  );
}

function Differs() {
  return (
    <span className="pv__dif">
      <span aria-hidden="true">≠</span> otro favorito
    </span>
  );
}

const VERDICT: Record<Verdict, { cls: string; label: string; path: string | null }> = {
  hit: { cls: "res res--v", label: "Acierto", path: "M20 6.5 9.5 17 4 11.5" },
  miss: { cls: "res res--d", label: "Fallo", path: "M17 7 7 17M7 7l10 10" },
  even: { cls: "res res--n", label: "A la par", path: null },
  nodecision: { cls: "res res--n", label: "Sin ganador", path: null },
};

function VerdictMark({ verdict }: { verdict: Verdict }) {
  const v = VERDICT[verdict];
  return (
    <span className="pv__res" data-verdict={verdict}>
      <span className={v.cls} aria-hidden="true">
        {v.path ? (
          <svg viewBox="0 0 24 24">
            <path d={v.path} />
          </svg>
        ) : (
          "–"
        )}
      </span>
      {v.label}
    </span>
  );
}

function Row({ row }: { row: ForecastRow }) {
  // [codex-4] The row's own source: the model where a fight lacks ours.
  const { bout, source, main, model, casas, verdict } = row;
  const fav = backed(bout, main);
  const tier = TIER_PLATE[main.tier];
  const differs = (other: ForecastLine | null) =>
    other != null && other.corner != null && main.corner != null && other.corner !== main.corner;
  const division = bout.weightClass ? formatWeightClass(bout.weightClass).replace(/^Peso /, "") : null;
  // The model's reasons, each pointing at the fighter it favours: the
  // breakdown of the why. Only when the model's line is there.
  const factorLine = source === "model" ? main : model;
  const factors = (factorLine?.factors ?? []).flatMap((f) => {
    const who = f.fighterId === bout.red.id ? bout.red : f.fighterId === bout.blue.id ? bout.blue : null;
    return who ? [{ label: featureLabel(f.name), who: lastName(who) }] : [];
  });
  return (
    <li className="pv" data-fight={bout.fightId}>
      <span className="pv__div">{division ?? ""}</span>
      <span className="pv__who">
        <Face fighter={bout.red} bout={bout} side="r" fav={main.corner === "red"} />
        <span className="pv__names">
          <b className={main.corner === "red" ? "is-fav" : undefined}>{lastName(bout.red)}</b>{" "}
          <span className="pv__vs">vs.</span>{" "}
          <b className={main.corner === "blue" ? "is-fav" : undefined}>{lastName(bout.blue)}</b>
        </span>
        <Face fighter={bout.blue} bout={bout} side="b" fav={main.corner === "blue"} />
        <span className="sr">
          : {bout.red.name} en la esquina roja, {bout.blue.name} en la azul
        </span>
      </span>
      <span className="pv__our">
        <small>{FORECAST_LABEL[source]}</small>
        <b>
          {fav ? lastName(fav) : "A la par"}
          {fav ? (
            <>
              {" "}
              {/* [pro] The exact % is extra; the favourite and the tier are free. */}
              <ProOnly>
                <span className="num num-m">{main.pct} %</span>
              </ProOnly>
            </>
          ) : null}
        </b>
      </span>
      <span className="pv__tr">
        <Plate variant={tier.variant}>{tier.label}</Plate>
        {verdict ? <VerdictMark verdict={verdict} /> : null}
      </span>
      {main.reason ? <p className="pv__why">{main.reason}</p> : null}
      <p className="pv__cmp">
        {main.lowConfidence ? (
          <span className="pv__src pv__poco">Pocos datos: estimación de referencia</span>
        ) : null}
        {/* [pro] The model against the bookmakers is extra. */}
        <ProOnly>
          {model ? (
            <span className="pv__src" data-src="modelo">
              Modelo: <b>{pickText(bout, model)}</b>
              {model.lowConfidence ? <span>(pocos datos)</span> : null}
              {differs(model) ? <Differs /> : null}
            </span>
          ) : null}
          <span className="pv__src" data-src="casas">
            Casas:{" "}
            {casas ? (
              <>
                <b>{pickText(bout, casas)}</b>
                {differs(casas) ? <Differs /> : null}
              </>
            ) : (
              "sin cuotas guardadas"
            )}
          </span>
        </ProOnly>
      </p>
      {factors.length > 0 ? (
        <p className="pv__fx">
          {/* [pro] The breakdown of the why is extra. */}
          <ProOnly>
            <span className="pv__fxk">Lo que más pesó en el modelo:</span>{" "}
            {factors.map((f, i) => (
              <span key={i}>
                {f.label} <span className="pv__fxw">(a favor de {f.who})</span>
                {i < factors.length - 1 ? " · " : null}
              </span>
            ))}
          </ProOnly>
        </p>
      ) : null}
    </li>
  );
}

export function ForecastsBlock({
  block,
  past,
  historyHref,
}: {
  block: ForecastBlock;
  past: boolean;
  /** [d-12] Where «Predicciones pasadas» takes (the history band); none without one. */
  historyHref?: string;
}) {
  const h = forecastHeadline(block);
  const lede =
    block.source === "ours"
      ? "Lo cerramos el viernes, tras el pesaje, con el modelo, las cuotas y el análisis de cada combate, y se guarda antes de la velada sin tocarlo después."
      : past
        ? "La cifra del modelo, guardada antes de la velada y cruzada con el resultado oficial. Un «a la par» nunca cuenta como acierto, y un empate o un sin resultado no entra en la cuenta."
        : "La cifra del modelo, calculada con las estadísticas de cada luchador y guardada antes de la velada, sin tocarla después.";
  return (
    <section className="band band--2 pv2" id="pronosticos" aria-labelledby="pv2-t">
      <div className="wrap">
        <Rotulo
          id="pv2-t"
          title="Pronósticos de la velada"
          meta={
            <>
              <b>{block.total === 1 ? "1 combate" : `${block.total} combates`}</b> · {FORECAST_LABEL[block.source]},
              con {block.source === "ours" ? "el modelo y las casas" : "las casas"} para comparar
            </>
          }
        />
        <div className="pv2__top">
          <Titular secondary lede={lede}>
            {h.pre}
            <b>{h.figure}</b>
            {h.post}
          </Titular>
          {historyHref ? (
            <a className="pv2__chip" href={historyHref}>
              Predicciones pasadas
            </a>
          ) : null}
        </div>
        {block.sections.map((s) => (
          <div key={s.key} className="pv2__g" role="group" aria-label={s.label}>
            <div className="grp">
              <h3>{s.label}</h3>
              <p>{s.rows.length === 1 ? "1 combate" : `${s.rows.length} combates`}</p>
            </div>
            <ol className="pv2__l" aria-label={`Pronósticos: ${s.label}`}>
              {s.rows.map((row) => (
                <Row key={row.bout.fightId} row={row} />
              ))}
            </ol>
          </div>
        ))}
        <ul className="pron__key" aria-label="Cómo leer la confianza">
          <li>
            <Plate>Confianza alta</Plate>
            {TIER_ALTA_MIN} % o más
          </li>
          <li>
            <Plate variant="dim">Confianza media</Plate>
            del {TIER_MEDIA_MIN} al {TIER_ALTA_MIN - 1} %
          </li>
          <li>
            <Plate variant="line">Pareja</Plate>
            {TIER_MEDIA_MIN - 1} % o menos
          </li>
          <li>
            <Differs />
            {block.source === "ours" ? "el modelo o las casas eligen al otro" : "las casas eligen al otro"}
          </li>
        </ul>
        <p className="card-note">
          {block.source === "ours" ? (
            <>
              El <b>{FORECAST_LABEL.ours}</b> es el nuestro: lo cerramos cada viernes, tras el pesaje. Debajo, para
              comparar, el <b>modelo</b> (su cifra guardada antes de la velada) y el <b>favorito de las casas</b> (las
              cuotas sin el margen de la casa).
            </>
          ) : (
            <>
              El <b>{FORECAST_LABEL.model}</b> es la cifra de nuestro modelo, guardada antes de la velada. Debajo, para
              comparar, el <b>favorito de las casas</b>: las cuotas guardadas a la vez, sin el margen de la casa. Con
              pocos datos de uno de los dos luchadores (menos de 3 peleas en la UFC), la cifra es solo una referencia y
              nunca pasa de confianza media.
            </>
          )}{" "}
          {/* [p-5] The draft page (noindex, not in the menu yet): only this links it. */}
          Qué datos usa el modelo, qué no sabe y cómo se mide: <Link href="/como-predecimos">Cómo predecimos</Link>.
        </p>
      </div>
    </section>
  );
}

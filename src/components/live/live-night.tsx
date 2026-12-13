import type { CSSProperties, ReactNode } from "react";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import {
  Tick,
  hourOf,
  inRunningOrder,
  lastName,
  methodWords,
  numWord,
  slotOf,
  type Slot,
  type SlotTimes,
} from "@/components/live/live-stats-band";
import { favoriteTally, favoriteWord, type FavoriteTally } from "@/lib/event-card";
import { EARLY_PRELIMS_LABEL } from "@/lib/event-sections";
import { bucketWinMethod } from "@/lib/fighter-highlights";
import { methodOf } from "@/lib/live-judges";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import { modelTally, type ModelForecast, type ModelTally } from "@/lib/model-tally";

// «LA NOCHE» (tanda 6b, piece B9; final/v2/directo.html, the cage band under
// «Combate a combate»): how many fights are decided and how many the
// bookmakers' favourite won (favoriteTally as is: it matches the home page),
// the night's track node by node, and — only once it is over — how the fights
// ended. Every figure and name comes from the view.
//
// [la-noche] The headline already gives the bookmakers' «6 de 8», so the
// counters do not repeat it: beside «combates resueltos» goes «X/N acertó
// nuestro modelo», from the model's forecast frozen before the night
// (fight_forecasts, p-1; lib/model-tally.ts), N being the decided fights with
// a forecast. The note «Cuando guardemos la predicción del modelo…» (C10) only
// stays when the read went fine and NO forecast was frozen for this night,
// which is when it is true; a failed read (null) says nothing either way. The
// model's hit is said in each node's aria-label; no new mark is drawn on the
// track (the marks are the bookmakers', the rótulo says so).
//
// Drawn lit (JaulaBand): the spotlight is decoration and content never waits
// for it. Nothing here moves: «lo que cae» (B11) is the one that animates.
// Server only (it imports lib/format.ts; never from the header).

const SLOT_LABEL: Record<Slot, string> = {
  early_prelims: EARLY_PRELIMS_LABEL,
  prelims: "Preliminares",
  main: "Estelar",
};
const SLOTS: Slot[] = ["early_prelims", "prelims", "main"];

type NodeKind = "fin" | "live" | "seal" | "next" | "pend";

function nodeKind(row: LiveRow): NodeKind {
  switch (row.state) {
    case "finished":
      return "fin";
    case "sealing":
      return "seal";
    // Amendment 2: only a fight ESPN confirms is «Ahora»; a deduced one is next.
    case "live":
      return row.confirmed ? "live" : "next";
    case "next":
      return "next";
    default:
      return "pend";
  }
}

type Finish = "KO" | "SUB" | "DEC";

/** How a decided fight ended: KO/TKO, submission or on the cards (nothing else is counted). */
function finishOf(row: LiveRow): Finish | null {
  if (row.outcome == null || row.outcome === "nc") return null;
  // bucketWinMethod reads the database's «SUB - Heel Hook» / «KO/TKO - Punch»
  // (formatMethod leaves the first one untranslated).
  switch (bucketWinMethod(row.bout.method)) {
    case "ko":
      return "KO";
    case "submission":
      return "SUB";
    case "decision":
      return "DEC";
    default:
      return null;
  }
}

/** «ninguna», «una», «dos»…: the prelims are feminine. */
const prelimWord = (n: number) => (n === 0 ? "ninguna" : n === 1 ? "una" : numWord(n));

/** The node's letters: the finish once decided, else its place in the night. */
function nodeCode(row: LiveRow, kind: NodeKind): string {
  if (kind !== "fin") return String(row.position);
  if (row.outcome === "nc") return "NC";
  if (row.outcome == null) return "—";
  return finishOf(row) ?? (row.outcome === "draw" ? "E" : "—");
}

function winnerOf(row: LiveRow) {
  return row.outcome === "red" ? row.bout.red : row.outcome === "blue" ? row.bout.blue : null;
}

function nodeLabel(row: LiveRow, kind: NodeKind, modelHit: boolean | null | undefined): string {
  const head = `Combate ${row.position}: ${row.bout.red.name} contra ${row.bout.blue.name}, `;
  switch (kind) {
    case "live":
      return `${head}en curso`;
    case "seal":
      return `${head}esperando al ganador`;
    case "next":
      return `${head}a continuación`;
    case "pend":
      return `${head}por empezar`;
  }
  const w = winnerOf(row);
  const how = methodWords(methodOf(row));
  let tail: string;
  if (w) tail = `gana ${w.name}${how ? ` por ${how}` : ""}`;
  else if (row.outcome === "draw") tail = "empate";
  else if (row.outcome === "nc") tail = "sin resultado";
  else tail = "terminado, sin ganador aún";
  const pick = row.pick;
  const market =
    pick.kind === "fav" && pick.hit != null ? (pick.hit ? ", ganó el favorito" : ", perdió el favorito") : "";
  const model =
    modelHit === undefined
      ? ""
      : modelHit === null
        ? "; el modelo los veía a la par"
        : modelHit
          ? "; el modelo acertó"
          : "; el modelo falló";
  return head + tail + market + model;
}

function nodeName(row: LiveRow, kind: NodeKind): string {
  if (kind === "fin") {
    const w = winnerOf(row);
    return w ? lastName(w.name) : row.outcome === "draw" ? "Empate" : row.outcome === "nc" ? "Sin resultado" : " ";
  }
  return kind === "live" ? "Ahora" : kind === "seal" ? "Esperando" : kind === "next" ? "Siguiente" : " ";
}

function Group({ slot, rows, at, model }: { slot: Slot; rows: LiveRow[]; at: string | null; model: ModelTally }) {
  const kinds = rows.map(nodeKind);
  // The line is filled up to the farthest fight that has started (on, sealing or over).
  const far = kinds.reduce((at, kind, i) => (kind !== "pend" && kind !== "next" ? i : at), -1);
  const nodes = rows.map((row, i) => {
    const kind = kinds[i];
    const pick = row.pick;
    const hit = kind === "fin" && pick.kind === "fav" ? pick.hit : null;
    return (
      <li key={row.bout.fightId} className={`nd nd--${kind}`} data-pos={row.position} aria-label={nodeLabel(row, kind, kind === "fin" ? model.hits.get(row.bout.fightId) : undefined)}>
        <span className={hit === true ? "nd__h ok" : "nd__h"}>{hit != null ? <Tick ok={hit} /> : null}</span>
        <span className="nd__b" aria-hidden="true">
          {nodeCode(row, kind)}
        </span>
        <span className="nd__n" aria-hidden="true">
          {nodeName(row, kind)}
        </span>
      </li>
    );
  });
  const fill = rows.length > 1 ? Math.max(0, far) / (rows.length - 1) : 0;
  return (
    <div className="grp" style={{ "--n": rows.length } as CSSProperties}>
      <p className="grp__l lbl">
        <b>{SLOT_LABEL[slot]}</b>
        {at ? ` · ${at}` : null}
      </p>
      <ol style={{ "--fill": Number(fill.toFixed(3)) } as CSSProperties}>{nodes}</ol>
    </div>
  );
}

/**
 * «Caen A y B, que eran favoritos.» / «Cae A, que era favorito.» [n-18] In the feminine when it is
 * a woman, or all of them are; with men and women, the masculine plural.
 */
function fallen(rows: LiveRow[]): string | null {
  const down = inRunningOrder(rows).filter((r) => r.state === "finished" && r.pick.kind === "fav" && r.pick.hit === false);
  const names = down.map((r) => (r.pick.kind === "fav" ? lastName(r.pick.name) : ""));
  if (names.length === 0) return null;
  const word = down.every((r) => favoriteWord(r.bout) === "favorita") ? "favorita" : "favorito";
  if (names.length === 1) return `Cae ${names[0]}, que era ${word}.`;
  return `Caen ${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}, que eran ${word}s.`;
}

/** «los cinco del estelar» / «4 de 5 en el estelar»; null with nothing to count there. */
function mainPart(t: FavoriteTally | null): string | null {
  if (!t) return null;
  if (t.ok === t.n) return t.n === 1 ? "el del estelar" : `los ${numWord(t.n)} del estelar`;
  return `${t.ok} de ${t.n} en el estelar`;
}

function Headline({ view }: { view: LiveView }) {
  const { state, rows, tally, resolved, total } = view;
  if (state === "previa") {
    const favs = rows.filter((r) => r.pick.kind === "fav").length;
    return (
      <p className="titular">
        <b>{total}</b> combate{total === 1 ? "" : "s"} esta noche
        {favs > 0 ? ` y las casas tienen favorito en ${numWord(favs)}` : " y las casas no tienen favorito en ninguno"}
      </p>
    );
  }
  if (!tally) {
    return (
      <p className="titular">
        <b>
          {resolved} de {total}
        </b>{" "}
        combates resueltos
      </p>
    );
  }
  const strong = (
    <b>
      {tally.ok} de {tally.n}
    </b>
  );
  if (state === "terminado") {
    const main = mainPart(favoriteTally(rows.filter((r) => slotOf(r) === "main").map((r) => r.bout)));
    const prelims = favoriteTally(rows.filter((r) => slotOf(r) !== "main").map((r) => r.bout));
    const parts = [main, prelims ? `${prelimWord(prelims.ok)} de las preliminares` : null].filter(Boolean);
    return (
      <p className="titular">
        El favorito de las casas gana {strong}
        {parts.length > 0 ? `: ${parts.join(" y ")}` : null}
      </p>
    );
  }
  const lede = fallen(rows);
  return (
    <p className="titular">
      El favorito de las casas gana {strong} con {resolved === 1 ? "un combate resuelto" : `${numWord(resolved)} combates resueltos`}
      {lede ? <small>{lede}</small> : null}
    </p>
  );
}

function Methods({ rows }: { rows: LiveRow[] }) {
  const count = (f: Finish) => rows.filter((r) => finishOf(r) === f).length;
  const items: [number, string][] = [
    [count("KO"), "por KO/TKO"],
    [count("SUB"), "por sumisión"],
    [count("DEC"), "a los puntos"],
  ];
  return (
    <ul className="methods" aria-label="Cómo acabaron los combates">
      {items.map(([n, words]) => (
        <li key={words}>
          <span className="num num-l">{n}</span> <span>{words}</span>
        </li>
      ))}
    </ul>
  );
}

export function LiveNight({
  view,
  slots,
  model = [],
}: {
  view: LiveView;
  slots?: SlotTimes;
  /** The model's forecasts frozen before the night (getModelForecasts): [] with none, null when the read failed. */
  model?: readonly ModelForecast[] | null;
}) {
  if (view.state === "sin" || view.rows.length === 0) return null;
  const { rows, resolved, total, tally } = view;
  const mt = modelTally(rows, model ?? []);
  // True only when the read went fine and nothing was frozen: not on a failed
  // read, nor when the forecasts are there but none fits a decided fight yet.
  const noneFrozen = model != null && model.length === 0;
  const ordered = inRunningOrder(rows);
  const groups = SLOTS.map((slot) => ({ slot, rows: ordered.filter((r) => slotOf(r) === slot) })).filter(
    (g) => g.rows.length > 0,
  );
  const meta: ReactNode = (
    <>
      <b>
        {resolved} de {total}
      </b>{" "}
      resueltos · las marcas dicen si ganó el favorito de las casas
    </>
  );
  return (
    <JaulaBand className="noche" labelledBy="noche-t">
      <Rotulo title="La noche" id="noche-t" meta={meta} />
      <div className="noche__g">
        <Headline view={view} />
        <div className="tot">
          <p className="tot__c">
            <span className="num num-l">
              {resolved}
              <em>/{total}</em>
            </span>
            <span>combates resueltos</span>
          </p>
          {mt.n > 0 ? (
            <p className="tot__c">
              <span className="num num-l">
                {mt.ok}
                <em>/{mt.n}</em>
              </span>
              <span>acertó nuestro modelo</span>
            </p>
          ) : null}
          {noneFrozen && tally ? (
            <p className="tot__nota">
              Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.
            </p>
          ) : null}
        </div>
      </div>
      <div className="track">
        {groups.map((g) => (
          <Group key={g.slot} slot={g.slot} rows={g.rows} at={hourOf(slots?.[g.slot])} model={mt} />
        ))}
      </div>
      {view.state === "terminado" ? <Methods rows={rows} /> : null}
    </JaulaBand>
  );
}


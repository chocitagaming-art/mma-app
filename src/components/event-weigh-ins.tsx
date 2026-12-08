import type { ReactNode } from "react";
import Link from "next/link";

import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { formatWeightClass } from "@/lib/format";
import { lbsToKg } from "@/lib/weigh-in";
import type { EventBout, EventWeighIn } from "@/lib/types";

// All under .wib (amendment 3 of plan-t6b; guarded by src/lib/directo-css.test.ts).
import "./pesaje.css";

// BE2 + 13.12: el pesaje oficial ("weigh-ins") de un evento. Server component
// puro: la página decide cuándo pedir los datos (pasados o semana de evento) y
// esta sección solo se pinta si hay filas registradas o vídeo.
//
// 13.12 (tanda 6b, B4): el diseño de final/v2/evento-pasado.html (.wib + .wi):
// UNA FILA POR COMBATE, la esquina roja a la izquierda, la azul a la derecha y
// la división con su límite en medio; «No dio el peso» en placa y la fila
// resaltada; el titular sale del dato. EventWeighIn no trae la esquina, así que
// se cruza con la cartelera (fightId + red.id/blue.id). Va en una <table> (no en
// el <ol> de la maqueta): son datos en columnas, y las e2e de la columna miden
// el marco de la tabla (evento-columna.spec, «la tabla del pesaje»).
//
// Migración 029: la sección lleva ADEMÁS el vídeo del pesaje, encima de la
// tabla. Las dos mitades son independientes —hay eventos con pesos y sin vídeo,
// y la víspera hay vídeo antes de que el pesaje esté volcado—, así que cada una
// se pinta por su cuenta y la sección entera desaparece si no hay ninguna.
//
// 🪤 LA FUENTE DEL VÍDEO NO SE ROTULA COMO OFICIAL. El pesaje lo retransmiten
// también canales de terceros (el del UFC 331 es de TheMacLife, no de la UFC),
// así que lo único que se afirma es lo que el vídeo dice ser: su título real.
// Mismo criterio que el componente EventLiveEmbed, y por el mismo motivo.
//
// (Y sin la etiqueta JSX escrita en este comentario a propósito:
// live-embed-callsites.test.ts cuenta los ficheros que la mencionan.)
//
// La sección entera (rótulo, vídeo y tabla) va en la columna centrada de
// 768 px, la misma del directo: en escritorio el vídeo se quedaba 96 px a la
// izquierda (tarea 9, 15-oct). Vale igual en la ficha del evento y en /en-vivo.

/** Division limits in pounds (UFC, unified rules). Longest name first, so «light heavyweight» wins over «heavyweight». */
const DIVISION_LIMIT_LBS: [string, number][] = (
  [
    ["strawweight", 115],
    ["flyweight", 125],
    ["bantamweight", 135],
    ["featherweight", 145],
    ["lightweight", 155],
    ["welterweight", 170],
    ["middleweight", 185],
    ["light heavyweight", 205],
    ["heavyweight", 265],
  ] as [string, number][]
).sort((a, b) => b[0].length - a[0].length);

/** The limit of a division in pounds; null for a catchweight, an open weight or no division. */
export function divisionLimitLbs(weightClass: string | null): number | null {
  if (!weightClass) return null;
  const key = weightClass.trim().toLowerCase();
  if (/catch|open/.test(key)) return null;
  return DIVISION_LIMIT_LBS.find(([name]) => key.includes(name))?.[1] ?? null;
}

type WeighInRow = {
  key: string;
  // null: a weigh-in that is not on the card, so its corners are unknown.
  bout: EventBout | null;
  red: EventWeighIn | null;
  blue: EventWeighIn | null;
};

/** One row per bout with at least one weigh-in, in card order; weigh-ins of a bout not on the card go last. */
function buildRows(weighIns: EventWeighIn[], bouts: EventBout[]): WeighInRow[] {
  const used = new Set<EventWeighIn>();
  const rows: WeighInRow[] = [];
  for (const bout of bouts) {
    const pick = (id: number | null) => {
      if (id == null) return null;
      const found = weighIns.find((w) => w.fightId === bout.fightId && w.fighterId === id) ?? null;
      if (found) used.add(found);
      return found;
    };
    const red = pick(bout.red.id);
    const blue = pick(bout.blue.id);
    if (red || blue) rows.push({ key: `b${bout.fightId}`, bout, red, blue });
  }
  // Not on the card (a bout cancelled after the scales, or a corner the card
  // does not know): grouped by fight, in the order they came, corners unknown.
  const orphans = new Map<number, EventWeighIn[]>();
  for (const w of weighIns) {
    if (used.has(w)) continue;
    orphans.set(w.fightId, [...(orphans.get(w.fightId) ?? []), w]);
  }
  for (const [fightId, list] of orphans) {
    for (let i = 0; i < list.length; i += 2) {
      rows.push({ key: `o${fightId}-${i}`, bout: null, red: list[i], blue: list[i + 1] ?? null });
    }
  }
  return rows;
}

/** The limit a fighter had to make: the division's, plus 1 lb without a title. */
function allowedLbs(bout: EventBout | null): number | null {
  const limit = divisionLimitLbs(bout?.weightClass ?? null);
  if (limit == null) return null;
  return bout?.isTitleFight ? limit : limit + 1;
}

// The mock-up's format (evento-pasado.html, lbs/kg): Spanish decimal comma and
// no «.0» on the pounds («205 lb», «155,5 lb»), one decimal on the kilos
// («93,0 kg»). The same in the row and in the headline. lib/weigh-in.ts keeps
// its English «205.0 lb» for whoever else uses it.
const isWeight = (lbs: number | null): lbs is number => lbs != null && Number.isFinite(lbs);
/** «205», «155,5»; «—» without a weight. */
const lbsText = (lbs: number | null) => (isWeight(lbs) ? String(Math.round(lbs * 10) / 10).replace(".", ",") : "—");
/** «93,0 kg»; «—» without a weight. */
const kgText = (lbs: number | null) => (isWeight(lbs) ? `${lbsToKg(lbs).toFixed(1).replace(".", ",")} kg` : "—");

/** The headline names the fighter by the surname, as the mock-up does (all but the first word). */
const surname = (name: string) => name.trim().split(/\s+/).slice(1).join(" ") || name.trim();

const hasWeight = (w: EventWeighIn | null) => w != null && isWeight(w.weightLbs);

/** The headline, written from the data; null when the data does not support one. */
function Headline({ rows, bouts }: { rows: WeighInRow[]; bouts: EventBout[] }) {
  // «Complete» is measured against the CARD too: buildRows makes no row for a
  // bout without any weigh-in (weigh_ins.py skips a bout match_bout cannot
  // pair; a late replacement's fighterId does not match), and «Todos dieron el
  // peso» or «el único» would then be claimed over a bout nobody weighed.
  const complete =
    rows.every((r) => hasWeight(r.red) && hasWeight(r.blue)) &&
    bouts.every((b) => rows.some((r) => r.bout === b && hasWeight(r.red) && hasWeight(r.blue)));
  const misses = rows.flatMap((r) =>
    [r.red, r.blue].filter((w): w is EventWeighIn => w?.missedWeight === true).map((w) => ({ w, row: r })),
  );

  if (misses.length >= 2) {
    return (
      <p className="titular titular--b">
        <b>{misses.length}</b> no dieron el peso
      </p>
    );
  }
  if (misses.length === 1) {
    const { w, row } = misses[0];
    const allowed = allowedLbs(row.bout);
    const who = surname(w.fighterName);
    const lead = complete ? `${who}, el único que no dio el peso` : `${who} no dio el peso`;
    return (
      <p className="titular titular--b">
        {isWeight(w.weightLbs) && allowed != null ? (
          <>
            {`${lead}: `}
            <b>{lbsText(w.weightLbs)}</b>
            {` lb para un límite de ${allowed}`}
          </>
        ) : (
          lead
        )}
      </p>
    );
  }
  return complete ? <p className="titular titular--b">Todos dieron el peso</p> : null;
}

/**
 * One side of a row. `corner` is the card's corner; "x" when the weigh-in is not
 * on the card and the corner is unknown (no red/blue class, and a screen reader
 * hears «Esquina sin confirmar» over the column header). The layout (left side,
 * right side) hangs from the cell's position in pesaje.css, not from the corner.
 */
function Side({ weighIn, corner }: { weighIn: EventWeighIn | null; corner: "r" | "b" | "x" }) {
  const unknown = corner === "x" ? <span className="sr-only">Esquina sin confirmar</span> : null;
  if (!weighIn) {
    return (
      <td className={`wi__c wi__c--${corner}`}>
        {unknown}
        <span className="wi__none" aria-hidden="true">
          —
        </span>
        <span className="sr-only">Sin pesaje registrado</span>
      </td>
    );
  }
  return (
    <td className={`wi__c wi__c--${corner}`}>
      {unknown}
      <div className="wi__f">
        <Link href={`/fighters/${weighIn.fighterId}`} className="wi__n">
          {weighIn.fighterName}
        </Link>
        <span className="wi__miss">
          <span className="wi__w">
            {isWeight(weighIn.weightLbs) ? `${lbsText(weighIn.weightLbs)} lb` : "—"}
            <small>{kgText(weighIn.weightLbs)}</small>
            {/* [d-6] 5.2: a white tick for whoever made the weight (never colour
                alone: the words are for a screen reader). */}
            {isWeight(weighIn.weightLbs) && !weighIn.missedWeight ? (
              <span className="wi__ok" title="Dio el peso">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M20 6.5 9.5 17 4 11.5" />
                </svg>
                <span className="sr-only">dio el peso</span>
              </span>
            ) : null}
          </span>
          {weighIn.missedWeight ? (
            <span className="plate" title="No alcanzó el límite de peso de su categoría">
              No dio el peso
            </span>
          ) : null}
        </span>
      </div>
    </td>
  );
}

function Division({ bout }: { bout: EventBout | null }) {
  const limit = divisionLimitLbs(bout?.weightClass ?? null);
  const name = bout?.weightClass ? formatWeightClass(bout.weightClass).replace(/^Peso\s+/, "") : "—";
  return (
    <td className="wi__k">
      {name}
      {/* [d-6] 5.2: the limit in kilos too («155 lb · 70,3 kg»). */}
      {limit != null ? (
        <>
          <b>{`${limit} lb`}</b>
          <i>{kgText(limit)}</i>
        </>
      ) : null}
    </td>
  );
}

/** The rows: one per bout, red left, blue right, division and limit in the middle. */
function WeighInTable({ rows }: { rows: WeighInRow[] }) {
  return (
    <table className="wi" aria-label="Pesos por combate: esquina roja a la izquierda, azul a la derecha">
      <colgroup>
        <col />
        <col className="wi__col-k" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Esquina roja</span>
          </th>
          <th scope="col">
            <span className="sr-only">División y límite</span>
          </th>
          <th scope="col">
            <span className="sr-only">Esquina azul</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.key}
            className={row.red?.missedWeight || row.blue?.missedWeight ? "miss" : undefined}
          >
            <Side weighIn={row.red} corner={row.bout ? "r" : "x"} />
            <Division bout={row.bout} />
            <Side weighIn={row.blue} corner={row.bout ? "b" : "x"} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function WeighInNote() {
  return (
    <p className="wi-note">
      Peso en libras (lb) y kilos. En un combate sin título se permite 1 lb por encima del límite de la
      división.
    </p>
  );
}

/**
 * [d-6] The weigh-in of /eventos/[id], inside «Vídeos de la velada» (option
 * 4.1 of maqueta-d-6): the heading, the headline and the note on the left and
 * the table on the right in the wide band; one column on a phone (evento.css,
 * .evv). No video here: it plays in the band's single player. null without rows.
 */
export function EventWeighInsBlock({
  weighIns,
  bouts,
  heading,
}: {
  weighIns: EventWeighIn[];
  bouts: EventBout[];
  // The block's rótulo («Pesaje oficial» and its day), h3 under the band's h2.
  heading: ReactNode;
}) {
  const rows = buildRows(weighIns, bouts);
  if (rows.length === 0) return null;
  return (
    <div className="wib wib--dos">
      <div className="wib__head">
        {heading}
        <Headline rows={rows} bouts={bouts} />
        <WeighInNote />
      </div>
      <div className="wib__rows">
        <WeighInTable rows={rows} />
      </div>
    </div>
  );
}

export function EventWeighInsSection({
  weighIns,
  bouts,
  videoId = null,
  videoTitle = null,
  eventName,
}: {
  weighIns: EventWeighIn[];
  // The card, to know each fighter's corner and division (EventWeighIn has neither).
  bouts: EventBout[];
  videoId?: string | null;
  videoTitle?: string | null;
  // Solo para el texto accesible del reproductor cuando el vídeo no trae
  // título. Opcional porque la tabla sola nunca lo ha necesitado.
  eventName?: string;
}) {
  if (weighIns.length === 0 && !videoId) {
    return null;
  }
  const rows = buildRows(weighIns, bouts);

  return (
    <section className="wib mx-auto mt-8 w-full max-w-3xl">
      {/* The h2 spans the column (evento-columna.spec measures it); the ink
          rule under the words is the inner .rotulo__t. */}
      <h2 className="wib__h">
        <span className="rotulo__t">Pesaje oficial</span>
      </h2>

      {videoId ? (
        <div className="wib__v">
          {/* t1/careo-marco (3-dic): a BIG player, so the frame of the live
              player and the face-off (square, the real thumbnail, the square
              white ▶) and the broadcast band under it. The «▶ Ver» monitor
              tab is for the small players only (h-10). */}
          <VideoBand brand="Pesaje oficial" title={videoTitle}>
            <FightVideoPlayer
              videoId={videoId}
              title={videoTitle ?? `Pesaje · ${eventName ?? "UFC"}`}
              label="Pesaje oficial"
            />
          </VideoBand>
        </div>
      ) : null}

      {rows.length === 0 ? null : (
        <div className="wib__rows">
          <Headline rows={rows} bouts={bouts} />
          <WeighInTable rows={rows} />
          <WeighInNote />
        </div>
      )}
    </section>
  );
}

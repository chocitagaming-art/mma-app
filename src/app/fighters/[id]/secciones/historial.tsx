import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Racha, ResultMark } from "@/components/broadcast/result-mark";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Pais } from "@/components/country-flag";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { historyHeadline, isFought } from "@/lib/ficha-view";
import { formatDate, formatMethod } from "@/lib/format";
import { promotionBadge, titlePlate } from "@/lib/promotion-badge";
import type { FighterHistoryItem } from "@/lib/types";
import { resolveFightVideoUrl } from "@/lib/video";

import { recordLabels, type FichaDetail, type FichaFighter } from "./comun";

// 7 · The whole history: UFC and outside it, with event and video per fight.
// The ten most recent in sight, the rest folded. Styles: ficha.css §7 and
// ficha-ac-historial.css.

function HistoryRow({ fight, fighterName }: { fight: FighterHistoryItem; fighterName: string }) {
  const badge = promotionBadge(fight);
  // [b-regionales]: «Título LFA» for another promotion's belt, «Título» for the UFC one
  const plate = titlePlate(fight);
  const isUfcRow = fight.origin !== "espn";
  const known = isFought(fight);
  const when = [fight.endRound != null ? `R${fight.endRound}` : null, fight.endTime].filter(Boolean).join(" ");
  return (
    <li className={fight.result === "loss" ? "hr hr--loss" : "hr"} data-origin={fight.origin ?? "ufc"}>
      {known ? (
        <ResultMark result={fight.result} />
      ) : (
        <span className="res res--n" role="img" aria-label="Resultado desconocido">
          —
        </span>
      )}
      <div className="hr__who">
        <b>
          {fight.opponentId ? (
            <Link href={`/fighters/${fight.opponentId}`}>{fight.opponentName ?? "Oponente desconocido"}</Link>
          ) : (
            (fight.opponentName ?? "Oponente desconocido")
          )}
          {/* banderas: the rival's flag and country */}
          <Pais nationality={fight.opponentNationality} size="s" className="hr__pais" />
          {fight.isTitleFight ? (
            <span className="plate plate--gold hr__tit" aria-label={plate.label} title={plate.label}>
              <span>{plate.text}</span>
            </span>
          ) : null}
        </b>
        <span className="hr__ev">
          {/* UFC rows: plain grey words, not the red tint (red only means
              action, live or result). The other promotions keep their colours
              (promotion-badge.ts). */}
          <span title={badge.label} className={`org ${isUfcRow ? "org--ufc" : badge.className}`}>
            <span>{badge.label}</span>
          </span>
          {fight.eventId ? (
            <Link href={`/eventos/${fight.eventId}`}>{fight.eventName ?? "Evento desconocido"}</Link>
          ) : (
            <span>{fight.eventName ?? "Evento desconocido"}</span>
          )}
        </span>
      </div>
      <span className="hr__info">
        <span className="hr__m">{known ? formatMethod(fight.method) : "Resultado desconocido"}</span>
        {when ? <span className="hr__t">{when}</span> : null}
        <span className="hr__d">{formatDate(fight.eventDate)}</span>
      </span>
      <span className="hr__acts">
        <a
          className="hr__video"
          href={resolveFightVideoUrl(fight.videoUrl, fighterName, fight.opponentName ?? "", fight.eventName ?? undefined)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Ver el combate ${fighterName} vs ${fight.opponentName ?? "oponente"}`}
        >
          Vídeo
        </a>
        {isUfcRow ? (
          <Link
            className="hr__go"
            href={`/fights/${fight.fightId}`}
            aria-label={`Ver la pelea contra ${fight.opponentName ?? "su rival"} del ${formatDate(fight.eventDate)}`}
          >
            <ArrowIcon />
          </Link>
        ) : null}
      </span>
    </li>
  );
}

const rowKey = (fight: FighterHistoryItem) => `${fight.origin ?? "ufc"}-${fight.fightId}`;

export function HistorialSection({
  fighter,
  fullHistory,
  ufcRecord,
}: {
  fighter: FichaFighter;
  /** The whole career, UFC and ESPN (mergeFightHistories), newest first. */
  fullHistory: FighterHistoryItem[];
  ufcRecord: FichaDetail["ufcRecord"];
}) {
  const histTitle = historyHeadline(fullHistory);
  // The same last ten the headline counts: without the rows of unknown result.
  const lastTen = fullHistory.filter(isFought).slice(0, 10);
  const { ufcRecordLabel, ufcFights, fightsLabel } = recordLabels(ufcRecord, fullHistory);
  return (
    <section className="band" id="historial" aria-labelledby="hs-t">
      <div className="wrap">
        <Rotulo
          id="hs-t"
          title="Historial"
          meta={
            <>
              {ufcFights > 0 ? (
                <>
                  Récord UFC <b>{ufcRecordLabel}</b>
                  {"\u00a0· "}
                </>
              ) : null}
              {fightsLabel}
              {"\u00a0· "}UFC y otras promociones
            </>
          }
        />
        {fullHistory.length ? (
          <>
            {/* d-7 «A + C»: the section's one protagonist figure, on its
                band (gold when it counts title fights, red when it counts wins) */}
            {histTitle ? (
              <FocoCifra figure={histTitle.figure} tone={histTitle.tone ?? "key"} title={histTitle.text} />
            ) : null}
            {lastTen.length ? (
              <>
                <Racha
                  results={lastTen.map((fight) => fight.result)}
                  label="Resultados de sus últimas peleas, de la más reciente a la más antigua"
                />
                <div className="fs-legend">
                  <span>
                    <ResultMark result="win" />
                    Victoria
                  </span>
                  <span>
                    <ResultMark result="loss" />
                    Derrota
                  </span>
                  {lastTen.length > 1 ? (
                    <span className="racha__dir">
                      <ArrowIcon />
                      La más reciente a la izquierda
                    </span>
                  ) : null}
                </div>
              </>
            ) : null}
            <p className="note">
              Peleas registradas en la UFC y en otras promociones (datos de ESPN); puede faltar alguna. Las estadísticas
              de la ficha solo cuentan peleas UFC.
            </p>
            {/* The ten most recent in sight; the rest of the career folded
                (in the DOM, so nothing is lost without JavaScript). */}
            <ol className="hist" data-testid="fight-history">
              {fullHistory.slice(0, 10).map((fight) => (
                <HistoryRow key={rowKey(fight)} fight={fight} fighterName={fighter.name} />
              ))}
            </ol>
            {fullHistory.length > 10 ? (
              <details className="hist-more">
                <summary className="btn btn--line">
                  Ver el historial completo · {fightsLabel}
                  <ChevronDown className="ico" aria-hidden />
                </summary>
                <ol className="hist hist--rest" start={11}>
                  {fullHistory.slice(10).map((fight) => (
                    <HistoryRow key={rowKey(fight)} fight={fight} fighterName={fighter.name} />
                  ))}
                </ol>
              </details>
            ) : null}
          </>
        ) : (
          <p className="empty" data-testid="history-empty">
            Sin peleas registradas.
          </p>
        )}
      </div>
    </section>
  );
}

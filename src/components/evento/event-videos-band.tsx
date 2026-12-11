import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { EventWeighInsBlock } from "@/components/event-weigh-ins";
import { EventVideosPlayer } from "@/components/evento/event-videos";
import { weighInDay, type EventVideoKind, type EventVideos } from "@/lib/event-videos";
import { listEs } from "@/lib/ficha-view";
import type { EventBout, EventWeighIn } from "@/lib/types";

// [d-6] (8-dic-2026) «Vídeos de la velada», the cage band of /eventos/[id]
// that replaces the three loose sections (careo, rueda de prensa, pesaje):
// the single player with its list and, under it, the weigh-in in two columns
// (maqueta-d-6-reproductor-pesaje.html, options 1.1 · 2.2 · 3.1 · 4.1 · 5.2).
//
// · No video and no weights: no band.
// · Weights but no video: no player; the weigh-in alone, and its rótulo is
//   the band's h2.
// · Videos of an upcoming event and no weights yet (the Thursday): the day of
//   the weigh-in, the eve of the night, where the table will be. Only while
//   that day is ahead (videos.weighInAhead): on the night itself, still
//   «upcoming» on the page, the Friday is gone and nothing is promised.
// Its CSS: evento.css, under .evd .evv (the table's own rules: pesaje.css).

const WORD: Record<EventVideoKind, string> = {
  countdown: "countdown",
  careo: "careo",
  prensa: "rueda de prensa",
  pesaje: "pesaje",
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function EventVideosBand({
  videos,
  weighIns,
  bouts,
  eventDate,
  sede,
}: {
  videos: EventVideos;
  weighIns: EventWeighIn[];
  bouts: EventBout[];
  eventDate: string | null;
  /** The venue, already in Spanish (sedeEs). */
  sede: string | null;
}) {
  const hasVideo = videos.sources.some((s) => s.videoId != null);
  if (!hasVideo && weighIns.length === 0) return null;

  const day = weighInDay(eventDate);
  const weighMeta = [day ? `${capital(day.dia)} ${day.mes}` : null, sede].filter(Boolean).join(" · ") || null;
  const weighHeading = (level: "h2" | "h3") => (
    <Rotulo as={level} id={level === "h2" ? "videos-t" : undefined} title="Pesaje oficial" meta={weighMeta} />
  );

  const words = videos.sources.map((s) => WORD[s.kind]);
  const fighters = new Set(bouts.flatMap((b) => [b.red.id, b.blue.id]).filter((id) => id != null)).size;

  return (
    <JaulaBand className="evv" labelledBy="videos-t">
      {hasVideo ? (
        <>
          <Rotulo
            id="videos-t"
            title="Vídeos de la velada"
            meta={
              words.length > 1 ? (
                <>
                  {capital(listEs(words))} · <b>en el mismo reproductor</b>
                </>
              ) : (
                capital(words[0])
              )
            }
          />
          <EventVideosPlayer {...videos} />
        </>
      ) : null}

      {weighIns.length > 0 ? (
        <EventWeighInsBlock weighIns={weighIns} bouts={bouts} heading={weighHeading(hasVideo ? "h3" : "h2")} />
      ) : videos.weighInAhead && day ? (
        <div className="wib">
          {weighHeading("h3")}
          <p className="titular titular--b">
            El pesaje oficial, la víspera: <b>{day.dia}</b> de {day.mesLargo}
            <small>
              {fighters > 0
                ? `La tabla con el peso de los ${fighters} luchadores aparece aquí en cuanto la publica la UFC.`
                : "La tabla con el peso de cada luchador aparece aquí en cuanto la publica la UFC."}
            </small>
          </p>
        </div>
      ) : null}
    </JaulaBand>
  );
}

// [d-6] (8-dic-2026) «Vídeos de la velada» of /eventos/[id]: the face-off, the
// press conference and the weigh-in in ONE player with a list beside it
// (maqueta-d-6-reproductor-pesaje.html; the owner chose 1.1, 2.2 and 3.1).
//
// Pure on purpose: the page builds the list on the server and the player
// (components/evento/event-videos.tsx) only switches between its entries.
//
// «PUBLISHED» (option 2.2, the last published plays first): the base has NO
// date for these videos (events.faceoff_video_id, press_video_id and
// weighin_video_id carry an id and a title, nothing else). So the order is the
// week's: the face-off (the week's press events), then the press conference,
// then the weigh-in (the day before the night). The one exception the data can
// prove is a POST-fight press conference: its title says so («Post-Fight Press
// Conference»), and it is published after the night, so it plays first. The
// LIST keeps the maqueta's order (careo, rueda de prensa, pesaje) either way.
//
// 3.1 «Vídeos de peleas» (a fight's own video) is not here: EventBout carries
// no videoUrl and getEventDetail, the hot query of the live night, is not
// widened for it. The group is simply not drawn.

export type EventVideoKind = "careo" | "prensa" | "pesaje";

export type EventVideoSource = {
  kind: EventVideoKind;
  /** null: still to come (the weigh-in of an upcoming event): a disabled «Pronto» entry. */
  videoId: string | null;
  /** What the block is: «Careo oficial», «Rueda de prensa», «Pesaje oficial». */
  label: string;
  /** The video's REAL title, or null: nothing is written on screen that the video did not say. */
  title: string | null;
  /** Only for the accessible name of the ▶ when there is no title: «Careo · <evento>». */
  fallbackTitle: string;
  /** For an entry still to come: «vie 11 dic · aún no publicado». */
  soon: string | null;
};

export type EventVideos = {
  /** Careo, rueda de prensa, pesaje (the week's order). Empty: no player at all. */
  sources: EventVideoSource[];
  /** The one the player shows first: the last published (null without any video). */
  defaultKind: EventVideoKind | null;
};

export type EventVideosInput = {
  eventName: string;
  /** The venue's civil date, «YYYY-MM-DD» (events.event_date). */
  eventDate: string | null;
  upcoming: boolean;
  faceoffVideoId: string | null;
  faceoffVideoTitle: string | null;
  pressVideoId: string | null;
  pressVideoTitle: string | null;
  weighinVideoId: string | null;
  weighinVideoTitle: string | null;
};

const POST_FIGHT = /\bpost[\s-]?(fight|pelea|combate|evento)\b|\bposterior\b|\btras la velada\b|\bdespu[eé]s de la velada\b/i;

/** True when the press conference's title says it came AFTER the night («Post-Fight Press Conference»). */
export function isPostFightPress(title: string | null): boolean {
  return title != null && POST_FIGHT.test(title);
}

const id = (value: string | null) => (value && value.trim() ? value.trim() : null);

// A civil day resolved already, formatted at midday in Madrid: the zone is
// explicit (hydration) and midday never slips to the day before or after.
const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", ...options });
const WEEKDAY_SHORT = fmt({ weekday: "short" });
const WEEKDAY_LONG = fmt({ weekday: "long" });
const MONTH_SHORT = fmt({ month: "short" });
const MONTH_LONG = fmt({ month: "long" });
const DAY = fmt({ day: "numeric" });

/** The weigh-in day: the day before the night, at the venue («vie 11 dic», «viernes 11 de diciembre»). */
export function weighInDay(
  eventDate: string | null,
): { corto: string; largo: string; dia: string; mes: string; mesLargo: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate ?? "");
  if (!m) return null;
  const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1, 12));
  if (Number.isNaN(at.getTime())) return null;
  const clean = (s: string) => s.replace(/\.$/, "");
  const day = DAY.format(at);
  const weekday = WEEKDAY_LONG.format(at);
  const mes = clean(MONTH_SHORT.format(at));
  const mesLargo = MONTH_LONG.format(at);
  return {
    corto: `${clean(WEEKDAY_SHORT.format(at))} ${day} ${mes}`,
    largo: `${weekday} ${day} de ${mesLargo}`,
    dia: `${weekday} ${day}`,
    mes,
    mesLargo,
  };
}

/** The videos of the night for the single player (careo, rueda de prensa, pesaje) and the one to show first: the last published. */
export function buildEventVideos(input: EventVideosInput): EventVideos {
  const pesajeId = id(input.weighinVideoId);
  // The same id is never listed twice: the weigh-in wins, then the face-off
  // (the room of /en-vivo, live-idle.tsx, uses the same rule).
  const careoId = id(input.faceoffVideoId) === pesajeId ? null : id(input.faceoffVideoId);
  const prensaId = [careoId, pesajeId].includes(id(input.pressVideoId)) ? null : id(input.pressVideoId);

  const entry = (kind: EventVideoKind, videoId: string | null, title: string | null, label: string, short: string) => ({
    kind,
    videoId,
    label,
    title: title && title.trim() ? title.trim() : null,
    fallbackTitle: `${short} · ${input.eventName}`,
    soon: null,
  });

  // rank = when it was published; the list order is the kind's (careo, prensa, pesaje).
  const ranked: { rank: number; source: EventVideoSource }[] = [];
  if (careoId) ranked.push({ rank: 1, source: entry("careo", careoId, input.faceoffVideoTitle, "Careo oficial", "Careo") });
  if (prensaId) {
    ranked.push({
      rank: isPostFightPress(input.pressVideoTitle) ? 4 : 2,
      source: entry("prensa", prensaId, input.pressVideoTitle, "Rueda de prensa", "Rueda de prensa"),
    });
  }
  if (pesajeId) ranked.push({ rank: 3, source: entry("pesaje", pesajeId, input.weighinVideoTitle, "Pesaje oficial", "Pesaje") });

  if (ranked.length === 0) return { sources: [], defaultKind: null };
  const defaultKind = ranked.reduce((last, r) => (r.rank > last.rank ? r : last)).source.kind;

  // The weigh-in still to come: always the day before the night, so it can be
  // promised for an upcoming event (and only next to a video that exists).
  const day = input.upcoming && !pesajeId ? weighInDay(input.eventDate) : null;
  if (day) {
    ranked.push({
      rank: 3,
      source: { ...entry("pesaje", null, null, "Pesaje oficial", "Pesaje"), soon: `${day.corto} · aún no publicado` },
    });
  }

  return { sources: ranked.map((r) => r.source), defaultKind };
}

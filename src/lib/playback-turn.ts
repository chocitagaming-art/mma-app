// The "turn manager" of the home page players: who may have a MOUNTED YouTube
// player right now. Pure logic, no DOM and no clock, so it runs the same in
// the browser, on the server and in the tests.
//
// Ported one to one from the owner's mockup (maqueta-shorts/escena.js, 29-sep-
// 2026, table tests in turno.test.js → lib/playback-turn.test.ts). The rules
// changed twice on 30-sep-2026, in both the same way, and once more on
// 21-oct-2026 for the hero short out of view (see below).
// The browser wiring (IntersectionObserver, hidden tab, "touched" detection)
// lives in components/playback/turn-controller.ts and only feeds this module.
//
// Two kinds of player (autoStart, set by each one):
//   · UFC TV and the event's live broadcast START ON THEIR OWN when they are
//     seen, muted.
//   · The hero short does NOT (the owner's decision, 30-sep-2026, night): it
//     plays only when the visitor starts it (its poster's ▶ or «Siguiente»),
//     and when it ends no other short starts. It is never a candidate here.
//
// What it enforces for what starts on its own (YouTube RMF and Developer
// Policies, see DECISIONS.md, 29-sep-2026):
//   - An automatic player is mounted only when MORE than half of it is visible
//     (the sticky header band does not count) for DWELL_MS in a row.
//   - At most ONE player mounted. An automatic one goes (back to its poster)
//     when it drops to half or less, with the tab hidden, with a blocker open
//     (the mobile menu) or with prefers-reduced-motion.
//   - Hidden tab, a blocker or prefers-reduced-motion: nothing starts on its own.
//   - Nor a player with the keyboard focus inside its box (its poster): the
//     poster is replaced by the iframe, and an automatic mount dropped the
//     focus on <body> (final review of the shorts branch, 30-sep-2026). It
//     starts when the focus leaves; Enter or Space on the poster start it as
//     the visitor's, and then the focus goes into the player.
//   - Two candidates at once: the larger visible area wins, then PRIORITY. No
//     page has two today (the home's slot shows ONE of the three; /en-vivo and
//     the event page, the broadcast): the tie-break keeps the rule defined.
//   - No player under MIN_PLAYER_PX x MIN_PLAYER_PX, the visitor's included.
//
// What the visitor chose is theirs (the owner's decision, DECISIONS.md,
// 30-sep-2026: YouTube's rules are about autoplay, not about what the visitor
// chose to watch). The visitor's player is one they started with a tap (the
// hero short is always one), or an automatic one they touched inside (sound,
// pause, full screen, PiP). It stays out of view, with the tab hidden (a
// pagehide too: the page may come back from the back/forward cache) and under
// an open menu, and nothing automatic starts while it holds the turn: if the
// visitor puts a short on, UFC TV makes way. It only goes when the visitor
// starts another player (one at a time still), when it drops under the
// 200x200 minimum, or in the one exception below. Out of view is the PiP
// case: the page cannot see a PiP inside a cross-origin iframe, the visitor
// scrolls or changes tab while it plays, and removing the iframe would close
// it.
//
// The exception, the hero short out of view (the owner, 21-oct-2026: «cuando
// haga scroll hacia abajo y llegue al UFC TV en directo, que se pare el vídeo
// de arriba y se ponga el directo sin pulsar»). A short is a minute of
// something the visitor is leaving behind; the slot under it is the live
// broadcast they scrolled down to. So once half or less of the short is in
// view (yieldsToAuto: only the hero registers it), an automatic player that
// may start on its own right now (every rule above: more than half in view
// for DWELL_MS, 200x200, no focus inside, tab visible, no blocker, no reduced
// motion) takes the turn from it: the short's iframe goes (its PiP closes,
// accepted when the owner asked for it) and the automatic one mounts muted,
// as always. A short still more than half in view (a tall screen) keeps it.
// Two guards of ours, both because the owner asked for what happens when the
// visitor SCROLLS DOWN to the slot:
//   · The visitor's tap is never undone where it was made. With no next
//     event (no Up Next block) the slot sits right under the hero, and on a
//     phone «Siguiente ›» can show under a frame scrolled half away with UFC
//     TV playing below it; started there, the short makes way only once the
//     visitor scrolls on: the short moves further out of view (to half or
//     less, or out of it altogether: leftAt), or the slot comes into view
//     from half or less at the tap (inViewAtStart). Without it the tap only
//     restarted UFC TV. Its first version counted only crossings of the half
//     line after the tap: a resting finger that moved UFC TV across it undid
//     the tap, and a short started half away stayed down to 0 % with UFC TV
//     in full view (review of 21-oct-2026). Hence the slot's state AT the
//     tap, and the 0 %.
//   · Not in full screen (document.fullscreenElement inside the short's
//     box): the visitor cannot scroll the page behind it, and only a relayout
//     there (the viewport grows on entering full screen, a phone turned)
//     could move it out of view. On leaving it, the rule as always. An
//     iPhone's own video player is not seen by the page: it is not covered.
// Back up, the short does not start again on its own: its poster shows that
// same short (shorts-hero.tsx, onYield; removed in s22 tanda 5), for a tap. With the keyboard focus
// inside its iframe (a tap inside, a start with Enter) the focus goes to the
// box of the player that took the turn, with no scroll: it used to fall on
// <body>, and the next Tab went back up to the hero (turn-controller.ts).
// Nothing else changes: the videos modal, a Hall of Fame fight and UFC TV the
// visitor put on stay as above, and a short cut by them (or under 200x200)
// still shows the next one, as before.
//
// One more exit, the hero short's end (timerAction): without the JS API its
// timer cannot tell the end from a pause. Untouched inside, it goes back to
// its poster (which shows the next short, ready for a tap: this one ended,
// it was not cut) and the turn is free, so UFC TV may start on its own if it
// is seen; a PiP opened with the browser's own button, with no tap inside,
// closes there. Touched inside, it stays as the visitor left it.
//
// No iframe_api, no enablejsapi, no postMessage (Developer Policies III.D.7:
// no undocumented APIs): "stop" means removing the iframe, and each short the
// visitor starts is a new iframe.

// Tie-break when two AUTOMATIC players show the same visible area: the
// event's live broadcast, UFC TV live, UFC TV's loop. The hero short is never
// one, so it has no entry.
export const PRIORITY: Readonly<Record<string, number>> = {
  evento: 3,
  "tv-directo": 2,
  "tv-bucle": 1,
};

// RMF: "must not initiate an automatic playback until ... more than half of
// the player is visible". The 400 ms keep a fast scroll from starting things.
export const DWELL_MS = 400;
export const HALF = 0.5;

// RMF: "a viewport that is at least 200px by 200px". Every player, the sheet too.
export const MIN_PLAYER_PX = 200;

const EMBED = "https://www.youtube-nocookie.com/embed/";

export type TurnOwner = "auto" | "user";

export type Turn = { id: string; owner: TurnOwner };

export type TurnPlayer = {
  id: string;
  priority: number;
  // May it start on its own (UFC TV, the event's broadcast)? The hero short
  // may not: only the visitor starts it.
  autoStart: boolean;
  // Visible fraction (0-1) and visible area in px², header band excluded.
  ratio: number;
  area: number;
  // When it went MORE than half visible (same clock as `now`), or null.
  aboveSince: number | null;
  // Big enough for a legal player (fitsMinimum).
  eligible: boolean;
  // The keyboard focus is inside its box (its poster): no automatic start.
  focused?: boolean;
  // The visitor's player that makes way for an automatic one once half or
  // less of it is in view: the hero short, and only it (21-oct-2026).
  yieldsToAuto?: boolean;
  // Only the exception above reads these four: what moved since the
  // visitor's tap. When its current mount started (the tap), and when it
  // last moved further out of view, from more than half visible to half or
  // less or out of the view altogether (same clock as `now`), or null.
  startedAt?: number | null;
  leftAt?: number | null;
  // The other players that were MORE than half in view at that tap.
  inViewAtStart?: readonly string[];
  // The page's full screen element is inside its box.
  fullscreen?: boolean;
};

export type TurnState = {
  now: number;
  pageVisible: boolean;
  blocked: boolean;
  reducedMotion: boolean;
  current: Turn | null;
  players: TurnPlayer[];
};

export type TimerAction = "stay" | "release";

/** Is this box (a getBoundingClientRect) big enough for a legal player? */
export function fitsMinimum(rect: { width: number; height: number }): boolean {
  return rect.width >= MIN_PLAYER_PX && rect.height >= MIN_PLAYER_PX;
}

function isAutoCandidate(p: TurnPlayer, now: number): boolean {
  return (
    p.autoStart &&
    p.eligible &&
    !p.focused &&
    p.ratio > HALF &&
    p.aboveSince != null &&
    now - p.aboveSince >= DWELL_MS
  );
}

// The automatic player that would start now: the larger visible area, then
// PRIORITY. `also` narrows the candidates further.
function bestCandidate(state: TurnState, also: (p: TurnPlayer) => boolean = () => true): TurnPlayer | undefined {
  const candidates = state.players.filter((p) => isAutoCandidate(p, state.now) && also(p));
  candidates.sort((a, b) => b.area - a.area || b.priority - a.priority);
  return candidates[0];
}

// The hero short out of view makes way (21-oct-2026) for `taker`, a
// candidate, only once the visitor scrolled on after the tap: the short moved
// further out of view (to half or less, or out of it altogether), or the
// automatic one came into view, from half or less AT the tap. Never in the
// scroll position of the tap, nor back in it. Not in full screen. With no
// start time known, the tap is long gone.
function makesWayFor(holder: TurnPlayer, taker: TurnPlayer): boolean {
  if (!holder.yieldsToAuto || holder.fullscreen || holder.ratio > HALF || taker.id === holder.id) return false;
  const tap = holder.startedAt;
  if (tap == null) return true;
  if (holder.leftAt != null && holder.leftAt >= tap) return true;
  return !(holder.inViewAtStart ?? []).includes(taker.id);
}

/** Who may have a mounted player right now. Returns { id, owner } or null. */
export function decideTurn(state: TurnState): Turn | null {
  const autoplayAllowed = state.pageVisible && !state.blocked && !state.reducedMotion;

  const current = state.current;
  const holder = current ? state.players.find((p) => p.id === current.id) : undefined;
  if (current && holder && holder.eligible) {
    // The visitor's player is theirs: out of view, tab hidden, menu open.
    // Except the hero short out of view, when an automatic player may start.
    if (current.owner === "user") {
      const taker = autoplayAllowed ? bestCandidate(state, (p) => makesWayFor(holder, p)) : undefined;
      return taker ? { id: taker.id, owner: "auto" } : { id: holder.id, owner: "user" };
    }
    // An automatic one only while it may start on its own and MORE than half
    // of it is visible.
    if (autoplayAllowed && holder.autoStart && holder.ratio > HALF) {
      return { id: holder.id, owner: "auto" };
    }
  }

  if (!autoplayAllowed) return null;
  const best = bestCandidate(state);
  return best ? { id: best.id, owner: "auto" } : null;
}

/**
 * What the hero short's timer does when it fires (the API duration + 2.5 s
 * after the iframe's load). Without the JS API a short the visitor paused,
 * unmuted or put in full screen looks the same as one that ended, so one they
 * TOUCHED inside stays as they left it: "stay". Otherwise it goes back to its
 * poster and the turn is free: "release". Never a next short on its own: the
 * poster shows it, and the visitor starts it (or «Siguiente»).
 */
export function timerAction(touched: boolean): TimerAction {
  return touched ? "stay" : "release";
}

/**
 * 9:16 only, unless every format is allowed: then the 4:5 ones go 2nd and 5th
 * (and so on, every third place), so they show up early in the list.
 */
export function orderShorts<T extends { format: string }>(all: T[], allFormats: boolean): T[] {
  const vertical = all.filter((s) => s.format === "9:16");
  if (!allFormats) return vertical;
  const out = [...vertical];
  all
    .filter((s) => s.format !== "9:16")
    .forEach((s, i) => out.splice(Math.min(1 + i * 3, out.length), 0, s));
  return out;
}

export type EmbedOptions = { mute: boolean };

function playerParams({ mute }: EmbedOptions): string {
  return mute ? "autoplay=1&mute=1&playsinline=1" : "autoplay=1&playsinline=1";
}

export function shortEmbedUrl(id: string, opts: EmbedOptions): string {
  return `${EMBED}${id}?${playerParams(opts)}`;
}

// Same shape as UFC TV in production (lib/ufc-tv.ts loopEmbedUrl, which is
// server-only): the first id goes in the path AND in `playlist`, or loop=1
// skips it.
export function loopEmbedUrl(ids: string[], opts: EmbedOptions): string {
  return `${EMBED}${ids[0]}?playlist=${ids.join(",")}&loop=1&${playerParams(opts)}`;
}

// ── Click-to-play clips (components/playback/click-to-play.tsx) ─────────────
// A video the visitor starts with a tap, inside the turn: the Hall of Fame's
// fight wing today (its own poster, nothing from Google until the tap), and
// the weigh-in / face-off facades later. Unmuted: the visitor started it.
// `start`/`end` cut a fight out of a marathon upload (4 of the 11 fights).

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export type ClipRange = { start?: number | null; end?: number | null };

/** A YouTube video id as YouTube writes it (11 characters). */
export function isYouTubeVideoId(id: string | null | undefined): id is string {
  return typeof id === "string" && YOUTUBE_ID.test(id);
}

function wholeSeconds(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * The range YouTube will accept: whole seconds, start >= 0, end after start.
 * Anything else is dropped (the whole video plays) rather than sent broken.
 */
export function normalizeClipRange(range: ClipRange): { start: number | null; end: number | null } {
  const start = wholeSeconds(range.start);
  const end = wholeSeconds(range.end);
  return { start, end: end != null && end > (start ?? 0) ? end : null };
}

/** youtube-nocookie player for a clip the visitor started. Throws on a bad id. */
export function clipEmbedUrl(id: string, range: ClipRange = {}): string {
  if (!isYouTubeVideoId(id)) throw new Error(`Not a YouTube video id: ${id}`);
  const { start, end } = normalizeClipRange(range);
  return `${EMBED}${id}?autoplay=1&playsinline=1${start != null ? `&start=${start}` : ""}${end != null ? `&end=${end}` : ""}`;
}

/**
 * The poster's link (youtube.com/watch, leaving the site, not embedding): what
 * a visitor without the page's JavaScript gets, and what a tap opens under the
 * 200x200 minimum. lib/ufc-tv.ts has one too, but it is server-only.
 */
export function clipWatchUrl(id: string, range: ClipRange = {}): string {
  if (!isYouTubeVideoId(id)) throw new Error(`Not a YouTube video id: ${id}`);
  const { start } = normalizeClipRange(range);
  return `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}`;
}

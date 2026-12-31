import { lastEventWinner, mainBoutOf } from "@/lib/event-card";
import { salaPhase } from "@/lib/live-sala";
import { sharedRead } from "@/lib/shared-read";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import type { LiveExtras, LiveView, SalaExtras } from "@/lib/live-view-types";
import { getFightPreview, type FightPreview } from "@/lib/previews";
import { getCardRoundStats } from "@/lib/queries/card-round-stats";
import { getFinishedFightRecap } from "@/lib/queries/finished-fight-recap";
import { getMainFightFigures } from "@/lib/queries/main-fight-figures";
import { getEventForecasts } from "@/lib/queries/model-forecasts";
import { getFighterBody, type WinnerBody } from "@/lib/queries/event-form";
import { getEventDetail, getEventWeighIns, getLastEventResults, getNextEventHero } from "@/lib/queries/events";
import type { EventBout, LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// What /en-vivo shows besides the card (T6b, B2). LiveSnapshot does not grow
// (live-snapshot.test pins its order of queries); these reads go here:
// - the focus fight's body photos (getFighterBody ×2), for the duel;
// - the next event and the last one, ONLY with no event («sin»), and the body
//   photos of the last one's main event winner (h-13, as the home's «Resultados»).
//
// It never throws. Each extra that fails is null and the page draws without
// it: an error here must not send /en-vivo to error.tsx and unmount the video
// (what a failing weigh-in did before s3).
//
// 🪤 The 60 s caches of getEventDetail / getFightDetail are not touched here.
// Server only: no client imports it (the layout's JS budget).

async function quietly<T>(label: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    console.error(`loadLiveExtras: ${label} degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}

const focusBodies = (view: LiveView) => boutBodies(view.focus?.bout);

// [seg-5] Everybody watching asks for the same two photos on every refresh, and
// they do not change in a night: one read a minute (lib/shared-read.ts).
const sharedBodies = sharedRead(60_000, async (redId: number | null, blueId: number | null) => {
  const bodyOf = (id: number | null): Promise<WinnerBody | null> =>
    id == null ? Promise.resolve(null) : getFighterBody(id);
  const [red, blue] = await Promise.all([bodyOf(redId), bodyOf(blueId)]);
  return { red, blue };
});

async function boutBodies(bout: EventBout | null | undefined): Promise<LiveExtras["bodies"]> {
  if (!bout) {
    return null;
  }
  try {
    return await sharedBodies(bout.red.id, bout.blue.id);
  } catch (error) {
    console.error("loadLiveExtras: getFighterBody degraded to null:", (error as { message?: string })?.message);
    return null;
  }
}

/**
 * h-13: the body photos of the last event's main event winner (as the home
 * fetches them for «Resultados»). Null without an event, without a winner
 * (draw, no contest, no result yet) or when the read fails.
 */
async function lastWinnerBodyOf(event: LastEventResults | null): Promise<WinnerBody | null> {
  const id = event ? lastEventWinner(event)?.id : null;
  if (id == null) {
    return null;
  }
  return quietly("getFighterBody (last winner)", () => getFighterBody(id));
}

/**
 * Canned mode with EN_VIVO_FIXTURE_FOTOS=1 only: the canned next main event
 * with each corner's REAL body photos from the base (the 1100's ids are real),
 * so «sin velada» shows full bodies as on a real day. A corner whose read
 * fails or has no body keeps the canned nulls: FaceOff falls back to his face.
 */
async function withCornerBodies(hero: NextEventHero | null): Promise<NextEventHero | null> {
  const main = hero?.mainEvent;
  if (!hero || !main) {
    return hero;
  }
  const dress = async (f: NextEventHeroFighter): Promise<NextEventHeroFighter> => {
    const body = f.id == null ? null : await quietly("getFighterBody (next main event)", () => getFighterBody(f.id!));
    return body ? { ...f, ...body } : f;
  };
  const [red, blue] = await Promise.all([dress(main.red), dress(main.blue)]);
  return { ...hero, mainEvent: { ...main, red, blue } };
}

/**
 * [d-20] «La sala»'s reads, by phase (lib/live-sala.ts): «revive» reads the
 * last night's main event (its figures, its samples, its official record per
 * round) and the forecasts frozen for it; «semana» reads the next card (🪤
 * getEventDetail as is: its 60 s cache is not touched), its weigh-in, its
 * frozen forecasts and, for the fights without one, this morning's previews.
 * Every read degrades on its own: the room draws what there is.
 */
async function loadSala(
  nextHero: NextEventHero | null,
  lastEvent: LastEventResults | null,
  snap: LiveSnapshot,
): Promise<SalaExtras> {
  const now = snap.now;
  if (salaPhase(nextHero, now) === "revive") {
    if (!lastEvent) return { last: null, next: null };
    const main = mainBoutOf(lastEvent.sections?.length ? lastEvent.sections.flatMap((s) => s.bouts) : lastEvent.bouts);
    // Finding 3 (8-dic-2026): a FINISHED fight, so its samples and record go
    // through one 5-minute cache (getFinishedFightRecap); every read here is
    // cached now. The live film elsewhere keeps its uncached readers.
    // [d-20] «Revive la última»: the record per round of the whole card, ONE
    // cached read (lib/queries/card-round-stats.ts); failing → null, no player.
    const [mainRaw, recap, forecasts, cardRounds, bodies] = await Promise.all([
      main ? quietly("getMainFightFigures", () => getMainFightFigures(main.fightId)) : Promise.resolve(null),
      main ? quietly("getFinishedFightRecap", () => getFinishedFightRecap(main.fightId)) : Promise.resolve(null),
      quietly("getEventForecasts (last)", () => getEventForecasts(lastEvent.id)),
      quietly("getCardRoundStats (last)", () => getCardRoundStats(lastEvent.id)),
      // [crece-6] the film's two figures: the card's bouts carry only the face
      boutBodies(main),
    ]);
    return {
      last: { mainRaw, samples: recap?.samples ?? [], acta: recap?.acta ?? [], forecasts, cardRounds, bodies },
      next: null,
    };
  }
  if (!nextHero) return { last: null, next: null };
  // The snapshot already read the candidate's detail and weigh-in (on Thursday
  // and Friday morning it IS the next night, still out of its 24 h window):
  // reused, so the uncached weigh-in is not asked twice per request.
  const same = snap.candidate?.id === nextHero.id && snap.event != null;
  const [event, weighIns, forecasts] = await Promise.all([
    same ? snap.event : quietly("getEventDetail (next)", () => getEventDetail(nextHero.id)),
    same ? snap.weighIns : quietly("getEventWeighIns (next)", () => getEventWeighIns(nextHero.id)),
    quietly("getEventForecasts (next)", () => getEventForecasts(nextHero.id)),
  ]);
  if (!event) return { last: null, next: null };
  // Frozen wins (lib/live-sala.ts previaView): a preview is only asked for a fight with no frozen model.
  const frozenPairs = new Set((forecasts?.model ?? []).map((f) => [f.redId, f.blueId].sort((a, b) => a - b).join("-")));
  const wanted = event.bouts.filter(
    (b) => b.red.id != null && b.blue.id != null && !frozenPairs.has([b.red.id, b.blue.id].sort((x, y) => x - y).join("-")),
  );
  const found = await Promise.all(
    wanted.map((b) => quietly("getFightPreview", () => getFightPreview(b.fightId, b.red.id, b.blue.id))),
  );
  const previews: Record<number, FightPreview> = {};
  wanted.forEach((b, i) => {
    const p = found[i];
    if (p) previews[b.fightId] = p;
  });
  return { last: null, next: { event, weighIns: weighIns ?? [], forecasts, previews } };
}

export async function loadLiveExtras(view: LiveView, snap: LiveSnapshot): Promise<LiveExtras> {
  if (snap.fixture) {
    // Canned mode: canned extras, no query (and the 1100's JSON stays out of
    // the real path, as in loadLiveSnapshot).
    const { enVivoFixtureExtras } = await import("@/lib/__fixtures__/en-vivo-estados");
    const canned = enVivoFixtureExtras(snap.fixture, view.focus != null, snap.now);
    // EN_VIVO_FIXTURE_FOTOS=1: the focus's REAL body photos from the base (the
    // 1100's ids are real), so the owner sees the duel as on a Saturday. Only
    // for a look by hand: the e2e run without it, with no base and no network.
    if (process.env.EN_VIVO_FIXTURE_FOTOS === "1" && canned.bodies) {
      return { ...canned, bodies: (await focusBodies(view)) ?? canned.bodies };
    }
    // The same for «sin»: the next main event's corners in full body (as the
    // home and a real Thursday draw them, h-13) and the last event's winner.
    if (process.env.EN_VIVO_FIXTURE_FOTOS === "1" && (canned.lastEvent || canned.nextHero)) {
      const [nextHero, lastWinnerBody] = await Promise.all([
        withCornerBodies(canned.nextHero),
        lastWinnerBodyOf(canned.lastEvent),
      ]);
      return { ...canned, nextHero, lastWinnerBody: lastWinnerBody ?? canned.lastWinnerBody };
    }
    return canned;
  }

  const idle = view.state === "sin";
  // [d-20] «La sala» draws no full-body winner any more (h-13's figure was the home's
  // recap): his photos are not asked for. lastWinnerBody stays in the type, null.
  const [bodies, nextHero, lastEvent] = await Promise.all([
    focusBodies(view),
    idle ? quietly("getNextEventHero", () => getNextEventHero()) : Promise.resolve(null),
    idle ? quietly("getLastEventResults", () => getLastEventResults()) : Promise.resolve(null),
  ]);
  const lastWinnerBody = null;
  const sala = idle ? await loadSala(nextHero, lastEvent, snap) : null;
  return { bodies, nextHero, lastEvent, lastWinnerBody, sala };
}

import { lastEventWinner } from "@/lib/event-card";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import type { LiveExtras, LiveView } from "@/lib/live-view-types";
import { getFighterBody, type WinnerBody } from "@/lib/queries/event-form";
import { getLastEventResults, getNextEventHero } from "@/lib/queries/events";
import type { LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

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

async function focusBodies(view: LiveView): Promise<LiveExtras["bodies"]> {
  const bout = view.focus?.bout;
  if (!bout) {
    return null;
  }
  const bodyOf = (id: number | null): Promise<WinnerBody | null> =>
    id == null ? Promise.resolve(null) : getFighterBody(id);
  try {
    const [red, blue] = await Promise.all([bodyOf(bout.red.id), bodyOf(bout.blue.id)]);
    return { red, blue };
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
  // The winner's photos wait only for the last event, not for the next one.
  const lastEventP = idle ? quietly("getLastEventResults", () => getLastEventResults()) : Promise.resolve(null);
  const [bodies, nextHero, lastEvent, lastWinnerBody] = await Promise.all([
    focusBodies(view),
    idle ? quietly("getNextEventHero", () => getNextEventHero()) : Promise.resolve(null),
    lastEventP,
    lastEventP.then(lastWinnerBodyOf),
  ]);
  return { bodies, nextHero, lastEvent, lastWinnerBody };
}

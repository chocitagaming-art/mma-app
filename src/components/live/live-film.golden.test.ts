import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveFilm } from "@/components/live/live-film";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import type { EventBoutFighter } from "@/lib/types";

// d-14 (the film of /fights/[id] redrawn like the live mock-up) must NOT change
// /en-vivo. This test freezes, byte for byte, the HTML that LiveFilm paints
// TODAY: the full film (decided and live), the mobile strip (option D) and a
// 5-round women's fight with no photos.
//
// ⚠️ The golden files in __golden__/ were generated ONCE from live-film.tsx as it
// is on main (3-dic-2026, before d-14 touched anything). A golden regenerated
// after a change proves nothing: if this test goes red, the change is the bug,
// not the golden. Regenerate them only when /en-vivo is meant to change, in a
// commit of its own that says so.
//
// Regenerated ON PURPOSE on 6-dic-2026 ([pelicula] [reloj], the owner's picks of
// docs/experiments/2026-12-06-fallos-1105/directo-2 and -3): the bars per round
// under the chart (.film__rb), the word under the clock («quedan» live, «final»
// once over) and, live, the clock, the aria-label and the marks' titles in the
// time LEFT. Nothing else in the markup changed (word diff checked).
//
// And again ON PURPOSE the same day (review fix [reloj]): once over, «final»
// goes only next to the record's official time (endRound/endTime props). These
// goldens have no record, so the decided film loses its «<small>final</small>»
// and nothing else (word diff checked: three files, one word each).
//
// And on 13-dic-2026 ([d-7], the owner's «fuera los restos viejos»): the four
// faces are PlateFace busts on their corner's plate instead of a square with a
// stripe over the chest. With the faces taken out, the five files are identical
// to the previous ones (checked by script).
//
// The fixture is the one of live-film.test.ts:52-59 (copied: importing a test
// file would run its tests twice). CountUp gives the final value on the first
// render (count-up.tsx), so the markup is stable.

function fighter(id: number, name: string, headshotUrl: string | null = null): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl,
    nationality: null,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

const RED = fighter(201, "Islam Makhachev", "https://example.test/islam.png");
const BLUE = fighter(202, "Pedro Ejemplar");

type Side = { ssl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

function sample(period: number, clock: string, red: Side, blue: Side = {}): FightTimelineSample {
  const mapped = mapFightTimelineSample({
    state: "in",
    status_name: `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { "201": { ssl: 0, ...red }, "202": { ssl: 0, ...blue } },
    sampled_at: "2026-11-29 22:00:00+00",
  });
  if (!mapped) throw new Error("bad fixture");
  return mapped;
}

const SAMPLES = [
  sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
  sample(1, "4:10", { ssl: 5 }, { ssl: 3 }),
  sample(1, "3:50", { ssl: 7, tdl: 1, ctrl: 20 }, { ssl: 4 }),
  sample(1, "3:20", { ssl: 9, tdl: 1, ctrl: 45, sub: 1 }, { ssl: 4 }),
  sample(1, "2:50", { ssl: 11, tdl: 3, ctrl: 60, sub: 1 }, { ssl: 8, kd: 1 }),
  sample(2, "3:40", { ssl: 18, tdl: 3, ctrl: 95, sub: 1 }, { ssl: 16, kd: 1 }),
];

const render = (props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
  renderToStaticMarkup(createElement(LiveFilm, { samples: SAMPLES, red: RED, blue: BLUE, ...props }));

/** The golden as committed (git may check it out with CRLF on Windows; the markup itself has no newline). */
const golden = (name: string) =>
  readFileSync(join(process.cwd(), "src/components/live/__golden__", name), "utf8").replace(/\r\n/g, "\n");

describe("LiveFilm · foto dorada de /en-vivo (d-14 no la cambia)", () => {
  it("golden decidido: live={false} → igual byte a byte a live-film-full.html", () => {
    expect(render({ live: false })).toBe(golden("live-film-full.html"));
  });

  it("golden directo: live={true} → igual a live-film-full-live.html (con film__nowline)", () => {
    const html = render({ live: true });
    expect(html).toContain("film__nowline");
    expect(html).toBe(golden("live-film-full-live.html"));
  });

  it("golden tira: part='strip' → igual a live-film-strip.html (ids -tira)", () => {
    const html = render({ part: "strip" });
    expect(html).toContain("-tira-");
    expect(html).toBe(golden("live-film-strip.html"));
  });

  it("golden tira en directo: part='strip', live={true} → igual a live-film-strip-live.html (con film__nowline)", () => {
    const html = render({ part: "strip", live: true });
    expect(html).toContain("film__nowline");
    expect(html).toContain("-tira-");
    expect(html).toBe(golden("live-film-strip-live.html"));
  });

  it("golden 5 asaltos sin foto: scheduledRounds=5, división femenina, sin headshotUrl → igual a live-film-full-5r.html", () => {
    const html = render({
      scheduledRounds: 5,
      weightClass: "Women's Strawweight",
      red: fighter(201, "Ana Ejemplo"),
      blue: fighter(202, "Lucía Muestra"),
    });
    expect(html).toContain("silhouette-headshot-female");
    expect(html).toBe(golden("live-film-full-5r.html"));
  });

  it("vacío: samples=[] → ''", () => {
    expect(render({ samples: [] })).toBe("");
    expect(render({ samples: [], part: "strip" })).toBe("");
  });
});

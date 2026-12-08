import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// [d-19] The two blocks of the fight template's mock-up A left out on 8-dic:
// «Últimas 5» (the tape's wide row) and the BMF plate.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { FightPageFaceOff } from "@/components/fight/fight-face-off";
import { LastFiveCell, lastFiveFightLabel } from "@/components/fight/last-five";
import { FightLastFiveSlot } from "@/app/fights/[id]/fight-slots";
import { bmfPorRotuloSql, cinturonPorRotuloSql } from "@/lib/cinturon-ufc";
import { sql } from "@/lib/db";
import type { LastFive, LastFiveFight } from "@/lib/queries/fight-last-five";
import { getFightDetail } from "@/lib/queries/fights";
import type { FightCompetitor, FightDetail } from "@/lib/types";

const sqlMock = vi.mocked(sql);
beforeEach(() => sqlMock.mockReset());

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function f(over: Partial<LastFiveFight> = {}): LastFiveFight {
  return {
    result: "win",
    date: "2025-06-28",
    opponent: "Dustin Poirier",
    opponentId: 50,
    method: "KO/TKO",
    promotion: "UFC",
    fightId: 101,
    ...over,
  };
}

const FIVE: LastFive = {
  red: [f(), f({ result: "win" }), f({ result: "loss" }), f({ result: "win" }), f({ result: "loss" })],
  blue: [
    f({ result: "win", opponent: "Brian Ortega" }),
    f({ result: "loss" }),
    f({ result: "nc", method: "Overturned" }),
    f({ result: "draw", method: "M-DEC" }),
    f({ result: "win", promotion: "Contender Series", fightId: null, method: "U-DEC", date: "2019-03-02" }),
  ],
};

describe("LastFiveCell · «Últimas 5»", () => {
  it("both corners: the wide row, label on top, five squares each, newest first, the surnames", () => {
    const html = renderToStaticMarkup(
      createElement(LastFiveCell, { lastFive: FIVE, redName: "Charles Oliveira", blueName: "Diego Lopes" }),
    );
    expect(html).toContain('class="ctape__c ctape__c--wide"');
    expect(texto(html)).toBe("Últimas 5 · la más reciente primero Oliveira V V D V D V D NC E V Lopes");
    const marks = [...html.matchAll(/class="(res res--[vdn])"/g)].map((m) => m[1]);
    expect(marks).toEqual([
      "res res--v", "res res--v", "res res--d", "res res--v", "res res--d",
      "res res--v", "res res--d", "res res--n", "res res--n", "res res--v",
    ]);
    expect(texto(html)).toContain("Oliveira");
    expect(texto(html)).toContain("Lopes");
    expect(html).toContain('aria-label="Charles Oliveira: de la más reciente a la más antigua"');
  });

  it("each square says its fight: result, rival, method, date and promotion", () => {
    expect(lastFiveFightLabel(f())).toBe("Victoria ante Dustin Poirier · KO/TKO · 28 jun 2025 · UFC");
    const espn = lastFiveFightLabel(FIVE.blue[4]);
    expect(espn).toMatch(/^Victoria ante Dustin Poirier · Decisión unánime · .*2019 · Contender Series$/);
    // no method stored → no «—» in the sentence
    expect(lastFiveFightLabel(f({ method: null, result: "loss" }))).toBe("Derrota ante Dustin Poirier · 28 jun 2025 · UFC");
    const html = renderToStaticMarkup(
      createElement(LastFiveCell, { lastFive: FIVE, redName: "Charles Oliveira", blueName: "Diego Lopes" }),
    );
    expect(html).toContain(`title="${lastFiveFightLabel(f())}"`);
    expect(html).toContain(`aria-label="${lastFiveFightLabel(f())}"`);
  });

  it.each([
    ["a failed read (null)", null],
    ["no read", undefined],
    ["red without fights", { red: [], blue: FIVE.blue }],
    ["blue without fights", { red: FIVE.red, blue: [] }],
    ["nobody", { red: [], blue: [] }],
  ])("%s → nothing drawn, never a gap", (_name, lastFive) => {
    const html = renderToStaticMarkup(
      createElement(LastFiveCell, { lastFive: lastFive as LastFive | null, redName: "A B", blueName: "C D" }),
    );
    expect(html).toBe("");
  });
});

function corner(id: number | null, name: string): FightCompetitor {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    stance: "Orthodox",
    heightCm: 178,
    reachCm: 188,
    wins: 35,
    losses: 11,
    draws: 0,
  };
}

function fight(extra: Partial<FightDetail> = {}): FightDetail {
  return {
    id: 21300,
    eventId: 900,
    eventName: "UFC 335",
    eventDate: "2026-12-12",
    location: "Las Vegas",
    weightClass: "Lightweight",
    scheduledRounds: 5,
    method: null,
    endRound: null,
    endTime: null,
    referee: null,
    winnerId: null,
    status: null,
    videoUrl: null,
    oddsRed: null,
    oddsBlue: null,
    red: corner(1, "Charles Oliveira"),
    blue: corner(2, "Diego Lopes"),
    redStats: null,
    blueStats: null,
    scorecards: [],
    ...extra,
  };
}

const finished = (extra: Partial<FightDetail> = {}) =>
  fight({ winnerId: 1, method: "KO/TKO", endRound: 2, endTime: "3:12", eventDate: "2025-06-28", ...extra });

describe("FightPageFaceOff · «Últimas 5» inside the tape", () => {
  it("the row goes at the end of the tape, inside it (upcoming and past)", () => {
    for (const fx of [fight(), finished()]) {
      const html = renderToStaticMarkup(
        createElement(FightPageFaceOff, {
          fight: fx,
          tapeExtra: createElement(LastFiveCell, { lastFive: FIVE, redName: fx.red.name, blueName: fx.blue.name }),
        }),
      );
      const tape = html.slice(html.indexOf('class="ctape ctape--fit"'));
      expect(tape.indexOf("ctape__c--wide")).toBeGreaterThan(tape.indexOf("Récord"));
      expect(tape.indexOf("ctape__c--wide")).toBeLessThan(tape.indexOf("cara__acts") === -1 ? Infinity : tape.indexOf("cara__acts"));
    }
  });

  it("without it, the face-off is the same as before", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    expect(html).not.toContain("ctape__c--wide");
    expect(html).toContain('class="ctape ctape--fit"');
  });
});

describe("FightLastFiveSlot · the page's streamed reader", () => {
  it("reads strictly before the fight's date and draws the row", async () => {
    const rows = [1, 2].flatMap((id) =>
      [0, 1].map((i) => ({
        fighter_id: id,
        fight_id: 10 * id + i,
        event_date: `2024-0${i + 1}-10`,
        opponent: "X Y",
        opponent_id: null,
        method: "U-DEC",
        result: i === 0 ? "win" : "loss",
        promotion: "UFC",
      })),
    );
    sqlMock.mockResolvedValueOnce(rows as never);
    const fx = finished();
    const el = await FightLastFiveSlot({ fight: fx, fightId: fx.id, isUpcoming: false, isCancelled: false });
    const html = renderToStaticMarkup(el);
    expect(sqlMock.mock.calls[0][1]).toEqual([1, 2, "2025-06-28", fx.id]);
    expect(html).toContain("ctape__c--wide");
    expect([...html.matchAll(/class="res res--/g)]).toHaveLength(4);
  });

  it("a failing query → the slot draws nothing and does not throw (the page stands)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValueOnce(new Error("statement timeout"));
    const fx = fight();
    const el = await FightLastFiveSlot({ fight: fx, fightId: fx.id, isUpcoming: true, isCancelled: false });
    expect(renderToStaticMarkup(el)).toBe("");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("a fight without date → no query, nothing drawn", async () => {
    const fx = fight({ eventDate: null });
    const el = await FightLastFiveSlot({ fight: fx, fightId: fx.id, isUpcoming: true, isCancelled: false });
    expect(renderToStaticMarkup(el)).toBe("");
    expect(sqlMock).not.toHaveBeenCalled();
  });
});

describe("the pages wire «Últimas 5» without risking the page", () => {
  const page = leer("../../app/fights/[id]/page.tsx");
  const beforeRender = page.slice(
    page.indexOf("export default async function FightDetailPage"),
    page.indexOf("  return (\n    <div>"),
  );

  it("/fights/[id]: streamed in its own <Suspense>, never in the awaited Promise.all", () => {
    expect(page).toMatch(/<Suspense fallback=\{null\}>\s*<FightLastFiveSlot \{\.\.\.slotProps\} \/>\s*<\/Suspense>/);
    expect(beforeRender).not.toContain("getFightLastFive(");
    expect(beforeRender).not.toContain("getLastFive(");
  });

  it("/fights/[id]: both face-offs (with and without the model block) carry the row", () => {
    expect(page.match(/<FightPageFaceOff [^\n]*tapeExtra=\{lastFiveRow\}/g) ?? []).toHaveLength(2);
  });

  it("/enfrentamiento: today's comparison, no date cut, through the never-throwing reader", () => {
    const enf = leer("../../app/enfrentamiento/page.tsx");
    expect(enf).toContain("getLastFive({ redId, blueId, before: null, excludeFightId: null })");
    expect(enf).toContain("lastFive={comparison ? lastFive : null}");
    const client = leer("../matchup-client.tsx");
    expect(client).toMatch(/tapeExtra=\{\s*<LastFiveCell/);
  });
});

/** ILIKE as Postgres reads it (case-insensitive, % any run). */
function ilike(value: string, pattern: string): boolean {
  const re = pattern
    .split("")
    .map((c) => (c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return new RegExp(`^${re}$`, "is").test(value);
}

describe("BMF · only from UFCStats' label", () => {
  const pattern = /^COALESCE\(fi\.bout_label ILIKE '([^']*)', false\)$/.exec(bmfPorRotuloSql("fi"))?.[1] ?? "";

  it.each([
    ["UFC BMF Title Bout", true],
    ["UFC Lightweight Title Bout", false],
    ["Lightweight Bout", false],
    ["Ultimate Fighter 33 Welterweight Tournament Title Bout", false],
  ])("«%s» → %s", (label, expected) => {
    expect(pattern).not.toBe("");
    expect(ilike(label, pattern)).toBe(expected);
  });

  it("a NULL label (a future bout until UFCStats publishes it) is false, never NULL", () => {
    expect(bmfPorRotuloSql("x")).toBe("COALESCE(x.bout_label ILIKE '%BMF%', false)");
  });

  it("the BMF is never a UFC belt: both rules exclude each other", () => {
    expect(cinturonPorRotuloSql("fi")).toContain("NOT ILIKE '%BMF%'");
  });

  it("getFightDetail asks for it and maps it to isBmfFight", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        id: 5,
        red_fighter_name: "A",
        blue_fighter_name: "B",
        red_id: null,
        blue_id: null,
        is_title_fight: false,
        is_bmf_fight: true,
      },
    ] as never);
    sqlMock.mockResolvedValue([] as never);
    const detail = await getFightDetail(5);
    expect(String(sqlMock.mock.calls[0][0])).toContain(`${bmfPorRotuloSql("fi")} as is_bmf_fight`);
    expect(detail?.isBmfFight).toBe(true);
    expect(detail?.isTitleFight).toBe(false);
  });

  it("upcoming BMF bout → the gold «Cinturón BMF en juego»; fought → «Cinturón BMF»", () => {
    const upcoming = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ isBmfFight: true }) }));
    expect(upcoming).toContain('<span class="plate plate--gold">Cinturón BMF en juego</span>');
    const past = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: finished({ isBmfFight: true }) }));
    expect(past).toContain('<span class="plate plate--gold">Cinturón BMF</span>');
    expect(past).not.toContain("en juego");
  });

  it("without the flag, no BMF plate (and a UFC belt keeps its own)", () => {
    const plain = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    expect(plain).not.toContain("BMF");
    const belt = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: finished({ isTitleFight: true }) }));
    expect(belt).toContain('<span class="plate plate--gold">Cinturón del peso ligero</span>');
    expect(belt).not.toContain("BMF");
  });
});

describe("«Últimas 5» CSS · the two corners never run into each other", () => {
  const css = leer("../../app/combate-marco.css");

  // Measured in Chromium (review of 8-dic-2026): side by side, each half needs ~145 px for the
  // dot and five squares plus the surname, so 1fr 1fr overlapped from 420 to 629 px.
  it("stacks one corner per line up to a 629 px tape, not only below 420", () => {
    const narrow = css.match(/@container cara-foot \(max-width:(\d+)px\)\{[^}]*ctape__c--wide\{grid-template-columns:1fr;/);
    expect(narrow).not.toBeNull();
    expect(Number(narrow![1])).toBeGreaterThanOrEqual(629);
  });

  it("a surname too long for its half is cut with an ellipsis instead of pushing the squares", () => {
    const rule = css.match(/\.l5__n\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain("min-width:0");
    expect(rule![1]).toContain("overflow:hidden");
    expect(rule![1]).toContain("text-overflow:ellipsis");
  });
});

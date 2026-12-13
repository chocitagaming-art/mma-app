import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FighterHistoryItem } from "@/lib/types";

import { HistorialSection } from "./historial";
import type { FichaDetail, FichaFighter } from "./comun";

// d-7 «A + C» · T7 · Historial (Op-AC-foco-y-esquinas, section 7): the band
// opens with ONE protagonist figure (gold when it talks about title fights, red
// when it counts wins), and the marks speak the corner code of the duels: V =
// red filled (he wins), D = blue hollow (the rival wins). NC and draw stay grey.

let nextId = 1;
function fight(result: FighterHistoryItem["result"], extra: Partial<FighterHistoryItem> = {}): FighterHistoryItem {
  const id = nextId++;
  return {
    fightId: id,
    eventId: 100 + id,
    eventName: `UFC ${id}`,
    eventDate: "2025-06-28",
    opponentId: 1000 + id,
    opponentName: `Rival ${id}`,
    result,
    method: "Decision - Unanimous",
    endRound: 3,
    endTime: "5:00",
    weightClass: "Lightweight",
    videoUrl: null,
    origin: "ufc",
    ...extra,
  };
}

const fighter = { id: 6493, name: "Charles Oliveira" } as FichaFighter;
const ufcRecord = { wins: 25, losses: 11, draws: 0 } as FichaDetail["ufcRecord"];
const render = (fullHistory: FighterHistoryItem[]) =>
  renderToStaticMarkup(createElement(HistorialSection, { fighter, fullHistory, ufcRecord }));

describe("HistorialSection: the foco band", () => {
  it("4 title fights among the last ten: a gold band whose figure «4» is b.t-belt.num-foco, the direct child of the .titular", () => {
    const history = [
      fight("win"),
      fight("win"),
      fight("loss", { isTitleFight: true }),
      fight("win"),
      fight("loss"),
      fight("win"),
      fight("loss", { isTitleFight: true }),
      fight("win"),
      fight("win", { isTitleFight: true }),
      fight("win", { isTitleFight: true }),
      fight("win"),
    ];
    const html = render(history);
    expect(html).toContain('<div class="foco-cifra foco-cifra--belt">');
    expect(html).toMatch(/<p class="titular foco-cifra__t"><b class="num num-foco t-belt">4<\/b>/);
    expect(html).toContain("de sus últimas 10 peleas fueron por el título");
    // one band, and the old small headline is gone
    expect(html.match(/class="titular /g)).toHaveLength(1);
    expect(html).not.toContain("titular--b");
  });

  it("no title fight: the wins, in red (a bare <b>, the key tone)", () => {
    const html = render([fight("win"), fight("loss"), fight("win"), fight("win", { isTitleFight: true, origin: "espn" })]);
    expect(html).toContain('<div class="foco-cifra foco-cifra--key">');
    expect(html).toMatch(/<p class="titular foco-cifra__t"><b class="num num-foco">3<\/b>/);
    expect(html).toContain("victorias en sus últimas 4 peleas");
  });

  it("no fight fought: no band, the empty state stays", () => {
    const html = render([]);
    expect(html).not.toContain("foco-cifra");
    expect(html).toContain('data-testid="history-empty"');
  });
});

describe("HistorialSection: the legend", () => {
  it("«Victoria» and «Derrota», with no gender and no corner, and the newest on the left", () => {
    const html = render([fight("win"), fight("loss")]);
    expect(html).toContain('<span class="res res--v" aria-label="Victoria">V</span>Victoria</span>');
    expect(html).toContain('<span class="res res--d" aria-label="Derrota">D</span>Derrota</span>');
    expect(html).not.toMatch(/esquina|gana él|el rival/);
    expect(html).toContain("La más reciente a la izquierda");
    expect(render([fight("win")]), "one square has no order to explain").not.toContain("La más reciente");
  });

  it("the note does not promise the whole career (ESPN can miss a fight)", () => {
    const html = render([fight("win")]);
    expect(html).not.toContain("carrera completa");
    expect(html).toContain("puede faltar alguna");
  });

  it("the rows keep their structure: ol.hist > li.hr with span.org and a.hr__video, folded ones too", () => {
    const history = Array.from({ length: 12 }, (_, i) => fight(i % 3 === 0 ? "loss" : "win"));
    const html = render(history);
    expect(html.match(/<li class="hr( hr--loss)?"/g)).toHaveLength(12);
    expect(html.match(/<span title="[^"]*" class="org /g)).toHaveLength(12);
    expect(html.match(/class="hr__video"/g)).toHaveLength(12);
    expect(html).toContain('<ol class="hist hist--rest" start="11">');
  });
});

describe("HistorialSection: a fight whose result nobody recorded (draw with no method)", () => {
  const unknown = () => fight("draw", { method: null, endRound: null, endTime: null, origin: "espn" });
  const squares = (html: string) => html.match(/<ol class="racha"[\s\S]*?<\/ol>/)?.[0].match(/class="res /g)?.length ?? 0;

  // Smilla Sundell (9160): «3 peleas registradas», V E E, under «1 victorias en sus últimas 1 peleas».
  it("the headline, the squares and the rows follow the same rule", () => {
    const html = render([fight("win"), unknown(), unknown()]);
    expect(html).toContain("victoria en su única pelea con resultado conocido");
    expect(squares(html)).toBe(1);
    expect(html.match(/<span class="res res--n" role="img" aria-label="Resultado desconocido">—<\/span>/g)).toHaveLength(2);
    expect(html.match(/<span class="hr__m">Resultado desconocido<\/span>/g)).toHaveLength(2);
    expect(html).not.toContain(">E</span>");
  });

  it("a real draw keeps its «E», in the squares too", () => {
    const html = render([fight("draw", { method: "Draw" }), fight("win")]);
    expect(squares(html)).toBe(2);
    expect(html.match(/>E<\/span>/g)).toHaveLength(2);
  });

  it("only unknown results: the rows, and no squares nor legend", () => {
    const html = render([unknown()]);
    expect(html).not.toContain('class="racha"');
    expect(html).not.toContain("fs-legend");
    expect(html.match(/<li class="hr"/g)).toHaveLength(1);
  });
});

describe("ficha-ac-historial.css", () => {
  const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha-ac-historial.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("}", at));
  };

  it("is one @layer components block, every rule under .ficha #historial", () => {
    expect(css.trim()).toMatch(/^@layer components \{[\s\S]*\}$/);
    expect(css.match(/@layer/g)).toHaveLength(1);
    const selectors = (css.match(/[^{}]+(?=\{)/g) ?? []).map((s) => s.trim()).filter((s) => !s.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim(), selector).toMatch(/^\.ficha #historial /);
    }
  });

  it("V: red filled (--tally-fill) with a WHITE letter (the black one gave ~3.6:1, crítica C)", () => {
    const v = rule(".ficha #historial .res--v");
    expect(v).toMatch(/background:\s*var\(--tally-fill\)/);
    expect(v).toMatch(/color:\s*#fff\b/);
  });

  it("D: hollow with a blue edge and a blue letter (--blue-hot); NC and draw are not recoloured", () => {
    const d = rule(".ficha #historial .res--d");
    expect(d).toMatch(/background:\s*none/);
    expect(d).toMatch(/color:\s*var\(--blue-hot\)/);
    expect(d).toMatch(/box-shadow:\s*inset 0 0 0 [\d.]+px var\(--blue-hot\)/);
    expect(css).not.toContain(".res--n");
  });

  it("never touches the header's squares nor another page: no bare .res--v/.res--d outside #historial", () => {
    expect(css).not.toMatch(/(^|[,{}]\s*)\.ficha \.(fh|racha|res)/m);
  });
});

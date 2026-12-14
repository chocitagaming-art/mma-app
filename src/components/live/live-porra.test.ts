import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LivePorra, LivePorraResult, PorraBoard, PorraResultView, porraAnnouncement } from "@/components/live/live-porra";
import { EMPTY_PORRA, porraResult, type PorraBout, type PorraCorner, type PorraResultBout, type PorraState } from "@/lib/porra";

// [d-20] The porra «¿Quién gana? Tú contra el modelo» and Sunday's «Tu porra»,
// as drawn. The server render is the empty porra (no hydration mismatch: the
// picks come in on the client); the boards with picks are drawn from a given
// state through the pure views.

const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:;])/g, "$1")
    .trim();

const BOUTS: PorraBout[] = [
  { fightId: 1, red: "Oliveira", blue: "Lopes", label: "Estelar · Peso Ligero", main: true, model: "blue" },
  { fightId: 2, red: "Pereira", blue: "Pavlovich", label: "Peso Pesado", main: false, model: "even" },
  { fightId: 3, red: "Moreno", blue: "Johnson", label: "Peso Mosca", main: false, model: null },
];
const DEADLINE = { closesAt: "2026-12-12T22:00:00.000Z", text: "las 23:00 del sábado" };
// Shorthand: a corner per fight, the fighter unknown (null): scored by the corner.
const byCorner = (m: Record<string, PorraCorner>) =>
  Object.fromEntries(Object.entries(m).map(([id, corner]) => [id, { corner, fighter: null }])) as PorraState["picks"];
const st = (picks: Record<string, PorraCorner>, model: Record<string, PorraCorner> = {}): PorraState => ({
  v: 2,
  picks: byCorner(picks),
  model: byCorner(model),
});

describe("LivePorra · the server render (= the first client render)", () => {
  const out = renderToStaticMarkup(createElement(LivePorra, { eventId: 1097, bouts: BOUTS, deadline: DEADLINE, closedAtRender: false }));

  it("its own section: «¿Quién gana?», «Tú contra el modelo · elige antes de las 23:00 del sábado»", () => {
    expect(out).toContain('aria-labelledby="porra-t"');
    expect(text(out)).toContain("¿Quién gana? Tú contra el modelo · elige antes de las 23:00 del sábado");
  });

  it("empty: «0 / 3», the invitation, every button unpressed", () => {
    expect(out).toMatch(/<div class="sala__pscore"><span class="num">0 \/ 3<\/span>/);
    expect(text(out)).toContain("Elige un ganador en cada combate. El domingo, la sala te dice quién acertó más: tú o el modelo.");
    expect(out.match(/aria-pressed="false"/g)).toHaveLength(6);
    expect(out).not.toContain('aria-pressed="true"');
  });

  it("every fight with two real buttons, the main event first and full width", () => {
    expect(out.match(/<button type="button"/g)).toHaveLength(6);
    expect(out).toMatch(/class="sala__pq sala__pq--main" role="group" aria-label="Oliveira contra Lopes"/);
    expect(out.indexOf("Oliveira")).toBeLessThan(out.indexOf("Pereira"));
  });

  it("the middle: the weight class and «Modelo: <surname>»; «a la par»; nothing with no forecast", () => {
    expect(text(out)).toContain("Estelar · Peso Ligero Modelo: Lopes");
    expect(text(out)).toContain("Peso Pesado Modelo: a la par");
    const moreno = out.slice(out.indexOf('aria-label="Moreno contra Johnson"'));
    expect(text(moreno.slice(0, moreno.indexOf("</div>")))).not.toContain("Modelo");
  });

  it("no % anywhere (the porra carries the favourite only)", () => {
    expect(out).not.toContain("%");
  });

  it("closed by the server's clock: the buttons are disabled and it says so", () => {
    const closed = renderToStaticMarkup(createElement(LivePorra, { eventId: 1097, bouts: BOUTS, deadline: DEADLINE, closedAtRender: true }));
    expect(closed.match(/disabled=""/g)).toHaveLength(6);
    expect(text(closed)).toContain("La porra ya está cerrada.");
    expect(text(closed)).toContain("Tú contra el modelo · cerrada 0 / 3");
  });

  it("no time for the night: no «elige antes de…» made up", () => {
    const html = renderToStaticMarkup(createElement(LivePorra, { eventId: 1097, bouts: BOUTS, deadline: null, closedAtRender: false }));
    expect(text(html)).not.toContain("elige antes");
  });

  // [d-20] review: the visible score changes with no click (the stored picks right after
  // hydration, the closing timer, another tab), so it is NOT a live region; the porra speaks
  // through a hidden line that is empty here (= on hydration) and filled only from the click.
  it("no unprompted speech: the score has no aria-live; the hidden polite line is empty", () => {
    expect(out).not.toMatch(/sala__pscore"[^>]*aria-live/);
    expect(out.match(/aria-live=/g)).toHaveLength(1);
    expect(out).toContain('<p class="sr-only" aria-live="polite"></p>');
  });

  it("says how the model's pick is worked out, once [p-5]", () => {
    expect(out.match(/href="\/como-predecimos"/g)).toHaveLength(1);
  });

  it("no link when no fight has the model's figure; «a la par» is one [p-5]", () => {
    const board = (models: PorraBout["model"][]) =>
      renderToStaticMarkup(
        createElement(LivePorra, {
          eventId: 1097,
          bouts: BOUTS.map((b, i) => ({ ...b, model: models[i] })),
          deadline: DEADLINE,
          closedAtRender: false,
        }),
      );
    expect(board([null, null, null])).not.toContain('href="/como-predecimos"');
    expect(board([null, "even", null])).toContain('href="/como-predecimos"');
  });

  it("no fights: nothing", () => {
    expect(renderToStaticMarkup(createElement(LivePorra, { eventId: 1097, bouts: [], deadline: DEADLINE, closedAtRender: false }))).toBe("");
  });
});

describe("PorraBoard · with picks", () => {
  const out = renderToStaticMarkup(createElement(PorraBoard, { bouts: BOUTS, deadline: DEADLINE, state: st({ "1": "red", "3": "blue" }), closed: false }));

  it("the picked corner is pressed, the other not", () => {
    const main = out.slice(out.indexOf('aria-label="Oliveira contra Lopes"'));
    expect(main).toMatch(/^[^]*?<button type="button" class="r" aria-pressed="true">Oliveira<\/button>[^]*?<button type="button" class="b" aria-pressed="false">Lopes<\/button>/);
  });

  it("«2 / 3» and the comparison with the model", () => {
    expect(out).toContain('<span class="num">2 / 3</span>');
    expect(text(out)).toContain("Coincides con el modelo en 0 de 1. En 1 vas contra él: ahí se decide la porra.");
  });

  it("with stored picks (after hydration) the hidden line stays empty: nothing is announced", () => {
    expect(out).toContain('<p class="sr-only" aria-live="polite"></p>');
  });

  it("the line a pick announces (what LivePorra puts in the hidden line from the click)", () => {
    expect(porraAnnouncement(st({ "1": "red", "3": "blue" }), BOUTS)).toBe(
      "2 de 3. Coincides con el modelo en 0 de 1. En 1 vas contra él: ahí se decide la porra.",
    );
    const said = renderToStaticMarkup(
      createElement(PorraBoard, { bouts: BOUTS, deadline: DEADLINE, state: st({ "1": "red" }), closed: false, announcement: "1 de 3. Algo." }),
    );
    expect(said).toContain('<p class="sr-only" aria-live="polite">1 de 3. Algo.</p>');
  });

  it("an empty storage after a reload draws the same as the server (EMPTY_PORRA)", () => {
    const a = renderToStaticMarkup(createElement(PorraBoard, { bouts: BOUTS, deadline: DEADLINE, state: EMPTY_PORRA, closed: false }));
    const b = renderToStaticMarkup(createElement(LivePorra, { eventId: 1097, bouts: BOUTS, deadline: DEADLINE, closedAtRender: false }));
    expect(a).toBe(b);
  });
});

const RESULTS: PorraResultBout[] = [
  { fightId: 1, red: "Oliveira", blue: "Lopes", outcome: "blue" },
  { fightId: 2, red: "Pereira", blue: "Pavlovich", outcome: "red" },
  { fightId: 3, red: "Moreno", blue: "Johnson", outcome: "draw" },
];

describe("LivePorraResult · Sunday", () => {
  it("on the server (and with no picks): nothing at all, never an empty box", () => {
    expect(renderToStaticMarkup(createElement(LivePorraResult, { eventId: 1097, eventName: "UFC 335", bouts: RESULTS }))).toBe("");
    expect(renderToStaticMarkup(createElement(PorraResultView, { eventName: "UFC 335", result: null }))).toBe("");
  });

  const result = porraResult(st({ "1": "blue", "2": "blue", "3": "red" }, { "1": "red", "2": "red", "3": "red" }), RESULTS);
  const out = renderToStaticMarkup(createElement(PorraResultView, { eventName: "UFC 335", result }));

  it("«Tu porra»: «Tú X de N · el modelo Y de N» and the verdict", () => {
    expect(out).toContain('aria-labelledby="porra-res-t"');
    expect(text(out)).toContain("Tu porra Tú contra el modelo · UFC 335");
    expect(text(out)).toContain("Tú 1 de 2 · el modelo 1 de 2");
    expect(text(out)).toContain("Empate con el modelo.");
  });

  it("«Dónde ibas contra el modelo»: each fight with who was right", () => {
    expect(text(out)).toContain("Dónde ibas contra el modelo");
    expect(out).toMatch(/<li data-fight="1" class="is-you"><b>Oliveira vs Lopes<\/b><span>Tú: Lopes · Modelo: Oliveira · ganó Lopes<\/span><span class="sala__pwho">Acertaste tú<\/span><\/li>/);
    expect(out).toMatch(/<li data-fight="2" class="is-model">[^]*?Acertó el modelo/);
  });

  it("the draw is out, and said", () => {
    expect(text(out)).toContain("Un combate que elegiste acabó en empate o sin resultado: no cuenta.");
  });

  // [d-20] review: every picked fight ended in a draw or a no contest. «Aún no hay ganador»
  // read as «results pending» and contradicted the note right below it.
  it("only draws / no contests picked: no «Aún no hay ganador», no empty score, just the note", () => {
    const r = porraResult(st({ "3": "red" }, { "3": "blue" }), RESULTS);
    const html = renderToStaticMarkup(createElement(PorraResultView, { eventName: "UFC 335", result: r }));
    expect(text(html)).not.toContain("Aún no hay ganador");
    expect(html).not.toContain("sala__pscore");
    expect(text(html)).toContain("Un combate que elegiste acabó en empate o sin resultado: no cuenta.");
  });

  it("picked fights with no result yet: «Aún no hay ganador en los combates que elegiste.»", () => {
    const r = porraResult(st({ "1": "red" }), [{ fightId: 1, red: "Oliveira", blue: "Lopes", outcome: null }]);
    const html = renderToStaticMarkup(createElement(PorraResultView, { eventName: "UFC 335", result: r }));
    expect(text(html)).toContain("Aún no hay ganador en los combates que elegiste.");
  });

  it("all with the model: no list, a line instead", () => {
    const same = porraResult(st({ "1": "blue" }, { "1": "blue" }), RESULTS);
    const html = text(renderToStaticMarkup(createElement(PorraResultView, { eventName: "UFC 335", result: same })));
    expect(html).not.toContain("Dónde ibas contra el modelo");
    expect(html).toContain("No fuiste contra el modelo en ningún combate");
  });
});

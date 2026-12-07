import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ForecastHistoryBand } from "@/components/evento/forecast-history";
import { buildForecastHistory, type ForecastSource } from "@/lib/forecasts";

// «Historial de aciertos» rendered from buildForecastHistory: what it says has
// to match the nights it counts.

const ev = (eventId: number, date: string) => ({ eventId, name: `UFC ${eventId}: Rojo vs. Azul`, date });
const fight = (eventId: number, fightId: number, winnerId: number | null, method: string | null = winnerId ? "KO/TKO" : null) => ({
  eventId,
  fightId,
  redId: fightId * 10,
  blueId: fightId * 10 + 1,
  winnerId,
  method,
});
const h = (source: ForecastSource, eventId: number, fightId: number, pRed = 0.6) => ({
  source,
  eventId,
  fightId,
  redId: fightId * 10,
  blueId: fightId * 10 + 1,
  pRed,
});

const render = (history: ReturnType<typeof buildForecastHistory>) =>
  renderToStaticMarkup(createElement(ForecastHistoryBand, { history }));
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const rowOf = (html: string, eventId: number) => html.match(new RegExp(`<tr data-ev="${eventId}">[\\s\\S]*?</tr>`))![0];

describe("ForecastHistoryBand", () => {
  it("[codex-5] a night half way is «sin medir todavía» and its partial score is not shown", () => {
    const html = render(
      buildForecastHistory([ev(1, "2026-10-17")], [fight(1, 1, 10), fight(1, 2, null)], [h("model", 1, 1), h("model", 1, 2)]),
    );
    expect(texto(rowOf(html, 1))).toContain("Sin medir todavía");
    expect(texto(html)).toContain("Aún no hay ninguna velada medida");
  });

  it("[codex-5] a night over with only draws or no contests does not say «falta el resultado oficial»", () => {
    const html = render(
      buildForecastHistory(
        [ev(1, "2026-10-17"), ev(2, "2026-10-24")],
        [fight(1, 1, 10), fight(2, 2, null, "Draw"), fight(2, 3, null, "Overturned")],
        [h("model", 1, 1), h("model", 2, 2), h("model", 2, 3)],
      ),
    );
    const t = texto(rowOf(html, 2));
    expect(t).not.toContain("Sin medir todavía");
    expect(t).not.toContain("falta el resultado oficial");
    expect(t).toContain("Sin ganador");
    expect(texto(html)).not.toContain("aún no se ha medido");
  });

  it("[codex-6] the headline counts the nights of ITS source, not every measured night", () => {
    const html = render(
      buildForecastHistory(
        [ev(1, "2026-10-17"), ev(2, "2026-10-24")],
        [fight(1, 1, 10), fight(2, 2, 20)],
        [h("ours", 1, 1), h("model", 2, 2)],
      ),
    );
    const t = texto(html);
    expect(t).toContain("Nuestro pronóstico acertó 1 de 1 en la única velada medida");
    expect(t).toContain("2 veladas medidas");
  });

  it("[codex-6] only the bookmakers measured: the headline says so, not «Aún no hay ninguna velada medida»", () => {
    const html = render(buildForecastHistory([ev(1, "2026-10-17")], [fight(1, 1, 10)], [h("casas", 1, 1)]));
    const t = texto(html);
    expect(t).not.toContain("Aún no hay ninguna velada medida");
    expect(t).toContain("El favorito de las casas acertó 1 de 1 en la única velada medida");
    // Not twice: the lede line of the bookmakers is for when they are not the headline.
    expect(t).not.toContain("El favorito de las casas, en");
  });

  it("[codex-6] every night pending: a column per source frozen, and the pending cell spans them (never colSpan 0)", () => {
    const html = render(
      buildForecastHistory([ev(1, "2026-12-12")], [fight(1, 1, null)], [h("model", 1, 1), h("casas", 1, 1)]),
    );
    expect(html).not.toContain('colSpan="0"');
    expect(html).not.toContain('colspan="0"');
    const heads = [...html.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Velada", "El modelo", "Favorito de las casas"]);
    expect(rowOf(html, 1)).toMatch(/colSpan="2"|colspan="2"/);
  });
});

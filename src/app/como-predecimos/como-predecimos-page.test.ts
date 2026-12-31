import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TIER_ALTA_MIN, TIER_MEDIA_MIN } from "@/lib/forecasts";

// [p-5] /como-predecimos, published on 14-dic-2026 with option B «con dibujos»
// (docs/ARCHIVO/planes/como-predecimos-2026-12-14/maqueta-cp-b.html): what the
// model uses, what it does not, how the forecast is frozen and how it is
// measured, in plain words and one small drawing per idea. The technical part
// is only inside «Para los curiosos». The words live in texto.ts.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/como-predecimos",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: Page, metadata } = await import("@/app/como-predecimos/page");
const { CURIOSOS_ID, TEXTO } = await import("@/app/como-predecimos/texto");

const render = () => renderToStaticMarkup(createElement(Page));
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:;)»])/g, "$1").trim();
const plegado = (html: string) => html.match(/<details[\s\S]*<\/details>/)?.[0] ?? "";
const fueraDelPlegado = (html: string) => html.replace(plegado(html), "");

describe("/como-predecimos", () => {
  it("is published: indexable, with its own title, description and canonical", () => {
    expect(metadata.robots).toBeUndefined();
    expect(metadata.title).toBe("Cómo predecimos los combates de la UFC");
    expect(metadata.description).toBe(TEXTO.entradilla.replaceAll("**", ""));
    expect(metadata.alternates?.canonical).toBe("/como-predecimos");
    expect(texto(render())).not.toMatch(/borrador|pendiente de revisión/i);
  });

  it("draws the eight sections of texto.ts, under one h1, and an index that reaches every one", () => {
    const html = render();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(TEXTO.secciones).toHaveLength(8);
    const t = texto(html);
    TEXTO.secciones.forEach((s, i) => {
      expect(t).toContain(s.titulo);
      expect(html).toContain(`href="#punto-${i + 1}"`);
      expect(html).toContain(`id="punto-${i + 1}"`);
    });
    // No marker of the text's bold reaches the page.
    expect(t).not.toContain("**");
  });

  it("says the facts checked in the model's code (not a word more)", () => {
    const html = render();
    const t = texto(html);
    // feature_engineering.py: 20 red-minus-blue differences, drawn one by one;
    // no odds among them.
    expect(t).toMatch(/20 Comparaciones entre los dos luchadores, en 4 grupos/);
    expect(html.match(/class="cp-dif"/g)).toHaveLength(20);
    expect(t).toMatch(/cuotas[^.]*nunca entran/);
    // api.py MIN_CONFIDENT_FIGHTS = 3 → lowConfidence.
    expect(t).toContain("menos de 3 combates");
    // The pre-UFC history: in the base, not read by the model (phase 4, NO ADOPTAR, 8-oct).
    expect(t).toMatch(/antes de la UFC/);
    // model_metrics.md: 1,059 test fights, 62.9 %, Brier 0.2266.
    expect(t).toContain("1.059");
    expect(t).toContain("62,9 %");
    expect(t).toContain("0,2266");
    // congelar_pronosticos.py: the normal save keeps what is there; a rival
    // change is a deliberate replacement; never over a night with a result.
    // «El sistema no deja sobrescribirla» was false, and «el programa que la
    // guarda no pisa lo que ya hay» read as an absolute (Codex, 9-dic).
    expect(t).not.toMatch(/el sistema no deja/);
    expect(t).not.toMatch(/el programa que la guarda no pisa lo que ya hay/);
    expect(t).toMatch(/El guardado normal no pisa lo que ya hay/);
    expect(t).toMatch(
      /si un combate cambia de rival antes de la velada, se sustituye a propósito el pronóstico de ese combate/,
    );
    expect(t).toMatch(/nunca se guarda nada de una velada que ya tenga algún resultado/);
  });

  it("the confidence rule is the code's (lib/forecasts.ts), in the words and in the drawing", () => {
    const t = texto(render());
    expect(t).toContain(`alta a partir del ${TIER_ALTA_MIN} %`);
    expect(t).toContain(`media del ${TIER_MEDIA_MIN} al ${TIER_ALTA_MIN - 1} %`);
    expect(t).toContain(`pareja con el ${TIER_MEDIA_MIN - 1} % o menos`);
    expect(t).toContain(`Pareja ${TIER_MEDIA_MIN - 1} % o menos`);
    expect(t).toContain(`Alta a partir del ${TIER_ALTA_MIN} %`);
  });

  it("the technical part is only inside «Para los curiosos», closed, and the links go into it", () => {
    const html = render();
    const dentro = texto(plegado(html));
    for (const dato of ["XGBoost", "3.386", "847", "0,2266", "al cuadrado"]) expect(dentro, dato).toContain(dato);
    const fuera = texto(fueraDelPlegado(html));
    for (const dato of ["XGBoost", "3.386", "847", "0,2266", "al cuadrado"]) expect(fuera, dato).not.toContain(dato);
    expect(html.match(/<details/g)).toHaveLength(1);
    expect(html).not.toMatch(/<details[^>]* open/);
    // The target sits INSIDE the fold: the browser itself opens a <details>
    // whose content is the fragment's target, so it also works without JS.
    expect(plegado(html)).toContain(`id="${CURIOSOS_ID}"`);
    expect(fueraDelPlegado(html)).not.toContain(`id="${CURIOSOS_ID}"`);
    // Index, section 3 and section 7.
    expect(fueraDelPlegado(html).match(new RegExp(`href="#${CURIOSOS_ID}"`, "g"))).toHaveLength(3);
  });

  it("Brier is the mean SQUARED error (what forecasts.ts computes), not a mean distance", () => {
    const t = texto(render());
    // A 50 % forecast is 0,50 away from what happened, but scores 0,25.
    expect(t).not.toContain("distancia media");
    expect(t).toMatch(/media del error al cuadrado/);
    expect(t).toContain("sacaría 0,25");
  });

  it("does not rank the model against the bookmakers with figures from different fights", () => {
    const t = texto(render());
    // 62,9 % comes from the 1,059 test fights; the 65-68 % of the favourites is a
    // general figure, not measured on those fights: no verdict can come out of it.
    expect(t).not.toMatch(/no les gana|les gana|batimos|mejor que las casas|peor que las casas/);
    expect(t).toContain("65 y el 68 %");
    expect(t).toMatch(/las dos cifras no se pueden comparar/);
    expect(t).toMatch(/no tenemos ninguna prueba de que el modelo acierte más que las casas/);
    expect(t).toContain("mismos combates");
  });

  it("the pre-UFC trial is told as measured (DECISIONS 8-oct): no better than the model in production, not adopted", () => {
    const t = texto(render());
    // Against the 27-jun bundle (arm R) it lost even with the debutants.
    expect(t).toMatch(/no mejoraba al modelo actual, ni siquiera con los debutantes/);
    expect(t).toContain("no se adoptó");
  });

  it("says it was written with AI help, and never talks about «el dueño»", () => {
    const t = texto(render());
    expect(t).toMatch(/con ayuda de IA/);
    expect(t).not.toMatch(/dueñ[oa]/i);
  });

  // «apuest» and «apost» are two different stems: «apost» alone let
  // «Haz una apuesta en este combate» through.
  const BETTING = /apuest|apost|consejo|invertir|ganar dinero|boleto|stake|\bpicks?\b|bet365/;

  it("the betting filter catches what it is there to catch", () => {
    for (const phrase of [
      "Haz una apuesta en este combate",
      "Apuesta segura",
      "Te aconsejamos apostar por el favorito",
      "Nuestro consejo: el rojo",
      "Mete un boleto en bet365",
      "Nuestros picks de la velada",
    ]) {
      expect(phrase.toLowerCase()).toMatch(BETTING);
    }
  });

  it("no betting and no betting advice", () => {
    expect(texto(render()).toLowerCase()).not.toMatch(BETTING);
  });
});

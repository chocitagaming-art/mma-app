import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// [p-5] /como-predecimos: a DRAFT, in plain words, of what the model uses,
// what it does not, how the forecast is frozen and how it is measured. The
// owner reads it before it is published: until then noindex, out of the menu
// and of the sitemap, reachable only from «Pronósticos de la velada». The
// text lives in texto.ts so it can be changed without touching the page.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/como-predecimos",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: Page, metadata } = await import("@/app/como-predecimos/page");
const { TEXTO } = await import("@/app/como-predecimos/texto");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("/como-predecimos", () => {
  it("noindex while it is a draft, and its own canonical", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.title).toBe("Cómo predecimos");
    expect(metadata.alternates?.canonical).toBe("/como-predecimos");
  });

  it("draws every section of texto.ts, under one h1, with the «Borrador» plate", () => {
    const html = renderToStaticMarkup(createElement(Page));
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    const t = texto(html);
    expect(TEXTO.secciones.length).toBeGreaterThanOrEqual(5);
    for (const s of TEXTO.secciones) expect(t).toContain(s.titulo);
    expect(TEXTO.borrador).toBe(true);
    expect(t).toContain("Borrador");
  });

  it("says the facts checked in the model's code (not a word more)", () => {
    const t = texto(renderToStaticMarkup(createElement(Page)));
    // feature_engineering.py: 20 red-minus-blue differences; no odds among them.
    expect(t).toContain("20 comparaciones");
    expect(t).toMatch(/cuotas[^.]*nunca entran/);
    // api.py MIN_CONFIDENT_FIGHTS = 3 → lowConfidence.
    expect(t).toContain("menos de 3 combates");
    // The pre-UFC history: in the base, not read by the model (phase 4, NO ADOPTAR, 8-oct).
    expect(t).toMatch(/antes de la UFC/);
    // model_metrics.md: 1,059 test fights, 62.9 %, Brier 0.2266.
    expect(t).toContain("1.059");
    expect(t).toContain("62,9 %");
    expect(t).toContain("0,2266");
    // congelar_pronosticos.py: immutable, never over a night with a result.
    // [p-5] But nothing in the BASE forbids it: the script inserts with ON
    // CONFLICT DO NOTHING and only --reemplazar overwrites, on purpose. «El
    // sistema no deja sobrescribirla» was false; say what the program does.
    expect(t).not.toMatch(/el sistema no deja/);
    // OPERACIONES.md: when a fight changes opponent but keeps its fight_id, the
    // procedure overwrites `modelo` with --reemplazar. Say so: not an absolute.
    // [p-5, Codex 9-dic] «el programa que la guarda no pisa lo que ya hay»,
    // right after announcing the exception, read as an absolute again. The
    // normal save keeps what is there; the rival change is a deliberate
    // replacement of that one fight; a night with any result is never saved.
    expect(t).not.toMatch(/el programa que la guarda no pisa lo que ya hay/);
    expect(t).toMatch(/El guardado normal no pisa lo que ya hay/);
    expect(t).toMatch(
      /si un combate cambia de rival antes de la velada, se sustituye a propósito el pronóstico de ese combate/,
    );
    expect(t).toMatch(/nunca se guarda nada de una velada que ya tenga algún resultado/);
  });

  it("Brier is the mean SQUARED error (what forecasts.ts computes), not a mean distance", () => {
    const t = texto(renderToStaticMarkup(createElement(Page)));
    // A 50 % forecast is 0,50 away from what happened, but scores 0,25.
    expect(t).not.toContain("distancia media");
    expect(t).toMatch(/Brier[^.]*al cuadrado/);
    expect(t).toContain("sacaría 0,25");
  });

  it("does not rank the model against the bookmakers with figures from different fights", () => {
    const t = texto(renderToStaticMarkup(createElement(Page)));
    // 62,9 % comes from the 1,059 test fights; the 65-68 % of the favourites is a
    // general figure, not measured on those fights: no verdict can come out of it.
    expect(t).not.toMatch(/no les gana|les gana|batimos|mejor que las casas|peor que las casas/);
    if (t.includes("65 y el 68")) expect(t).toMatch(/no (se )?(pueden|puede) comparar/);
    expect(t).toContain("mismos combates");
  });

  it("the pre-UFC trial is told as measured (DECISIONS 8-oct): no better than the model in production, not adopted", () => {
    const t = texto(renderToStaticMarkup(createElement(Page)));
    // Against the 27-jun bundle (arm R) it lost even with the debutants.
    expect(t).toMatch(/no mejoraba al modelo actual, ni siquiera con los debutantes/);
    expect(t).toContain("no se adoptó");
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
    const t = texto(renderToStaticMarkup(createElement(Page))).toLowerCase();
    expect(t).not.toMatch(BETTING);
  });

  it("not in the menu nor in the sitemap yet", () => {
    for (const file of ["src/components/site-header.tsx", "src/components/site-footer.tsx", "src/app/sitemap.ts"]) {
      expect(readFileSync(file, "utf8")).not.toContain("como-predecimos");
    }
  });
});

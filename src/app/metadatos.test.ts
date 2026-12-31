import { describe, expect, it, vi } from "vitest";

// glob-7 (14-dic-2026): what Google and a shared link say about the main
// pages. The home still sold «perfiles de peleadores» and the layout's default
// description named the database engine; nothing mentioned the live results or
// the predictions, which is what the site is for.

vi.mock("next/font/local", () => ({ default: () => ({ variable: "", className: "" }) }));

const { metadata: layout } = await import("@/app/layout");
const { metadata: home } = await import("@/app/(portada)/page");
const { metadata: trends } = await import("@/app/tendencias/page");
const { metadata: fighters } = await import("@/app/fighters/page");
const { metadata: events } = await import("@/app/eventos/page");
const { metadata: rankings } = await import("@/app/clasificacion/page");
const { metadata: today } = await import("@/app/ufc-hoy/page");
const { metadata: live } = await import("@/app/en-vivo/page");
const { metadata: matchup } = await import("@/app/enfrentamiento/page");
const { metadata: hall } = await import("@/app/salon-de-la-fama/page");
const { metadata: method } = await import("@/app/como-predecimos/page");
const { metadata: privacy } = await import("@/app/privacidad/page");
const { default: manifest } = await import("@/app/manifest");

const TEMPLATE = (layout.title as { template: string }).template;
const page = (meta: { title?: unknown; description?: string | null }) => ({
  title: TEMPLATE.replace("%s", String(meta.title)),
  description: meta.description ?? "",
});
const PAGES = {
  eventos: page(events),
  clasificacion: page(rankings),
  "ufc-hoy": page(today),
  "en-vivo": page(live),
  enfrentamiento: page(matchup),
  salon: page(hall),
  portada: { title: (home.title as { absolute: string }).absolute, description: home.description ?? "" },
  tendencias: { title: TEMPLATE.replace("%s", String(trends.title)), description: trends.description ?? "" },
  luchadores: { title: TEMPLATE.replace("%s", String(fighters.title)), description: fighters.description ?? "" },
  layout: { title: (layout.title as { default: string }).default, description: layout.description ?? "" },
};

describe("títulos y descripciones", () => {
  it.each(Object.entries(PAGES))("%s: cabe en el resultado de Google", (_, { title, description }) => {
    expect(title.length, title).toBeLessThanOrEqual(62);
    expect(description.length, description).toBeGreaterThanOrEqual(110);
    expect(description.length, description).toBeLessThanOrEqual(160);
  });

  // [crece-1] «Eventos», «Clasificación» or «Enfrentamiento» alone are what the
  // menu calls them, not what anybody types into Google.
  it.each([
    [page(events).title, /cartelera ufc.*resultados/i],
    [page(rankings).title, /ranking ufc/i],
    [page(today).title, /ufc hoy.*hora en españa.*dónde verlo/i],
    [page(live).title, /ufc en directo/i],
    [page(matchup).title, /luchadores ufc.*predicción/i],
    [page(hall).title, /salón de la fama de la ufc/i],
    [page(method).title, /combates de la ufc/i],
  ])("%s: says what people search for", (title, words) => {
    expect(title).toMatch(words);
    expect(title.length, title).toBeLessThanOrEqual(62);
  });

  it("no two pages share a title or a description, and none is cut short", () => {
    const all = [...Object.values(PAGES), page(method), page(privacy)];
    expect(new Set(all.map((p) => p.title)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.description)).size).toBe(all.length);
    for (const p of all) expect(p.description.length, p.description).toBeLessThanOrEqual(160);
  });

  it("«luchadores», never «peleadores», and no database engine, the manifest included", () => {
    const all = [...Object.values(PAGES).flatMap((p) => [p.title, p.description]), manifest().description ?? ""].join(" ");
    expect(all).not.toMatch(/peleador|neon|postgres|base de datos/i);
    expect(all).toMatch(/luchador/i);
  });

  it("the home, the layout and the manifest say what the site does: live results and predictions", () => {
    for (const text of [PAGES.portada.description, PAGES.layout.description, manifest().description ?? ""]) {
      expect(text).toMatch(/resultados en directo/i);
      expect(text).toMatch(/predicciones/i);
    }
  });
});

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
const { default: manifest } = await import("@/app/manifest");

const TEMPLATE = (layout.title as { template: string }).template;
const PAGES = {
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

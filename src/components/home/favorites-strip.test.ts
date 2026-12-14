import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FavoriteFighter } from "@/lib/favorites";

// portada-4 (14-dic-2026): «Tus favoritos» with the new site's pieces. Markup
// only (environment "node"); the stored list, the fetch and the heights are
// e2e/favoritos.spec.ts.

let saved: FavoriteFighter[] = [];
vi.mock("@/components/favorites/use-favorites", () => ({
  useFavorites: () => ({ favorites: saved, toggle: vi.fn(), fillNationalities: vi.fn(), isFavorite: () => false }),
}));

const { FavoritesStrip } = await import("@/components/home/favorites-strip");
const html = (suggestion: { id: number; name: string } | null = null) =>
  renderToStaticMarkup(createElement(FavoritesStrip, { suggestion }));
const fighter = (id: number): FavoriteFighter => ({ id, name: `Luchador ${id}`, headshotUrl: null, addedAt: id });

beforeEach(() => {
  saved = [];
});

describe("«Tus favoritos» de la portada", () => {
  it("sin ninguno no desaparece: explica la estrella y propone con quién probarla", () => {
    const out = html({ id: 4107, name: "Israel Adesanya" });
    expect(out).toMatch(/<section class="band[^"]*" aria-labelledby="fav-t">/);
    expect(out).toContain("Marca a tus luchadores con la estrella de su ficha y aparecerán aquí.");
    expect(out).toMatch(/<a href="\/fighters\/4107">Prueba con Israel Adesanya<\/a>/);
    expect(html(null)).not.toContain("Prueba con");
  });

  it("con favoritos, una ficha por luchador con su enlace y su botón de quitar", () => {
    saved = [fighter(1), fighter(2)];
    const out = html({ id: 4107, name: "Israel Adesanya" });
    expect(out).not.toContain("Prueba con");
    expect(out).toContain('href="/fighters/1"');
    expect(out).toContain('aria-label="Quitar a Luchador 2 de favoritos"');
    // the old look (rounded shadcn tiles, emerald links) is gone
    expect(out).not.toMatch(/rounded-|gradient|emerald|text-muted-foreground/);
  });

  it("con más de doce lo dice en vez de cortar en silencio", () => {
    saved = Array.from({ length: 15 }, (_, i) => fighter(i + 1));
    const out = html();
    expect(out.match(/aria-label="Quitar a /g)).toHaveLength(12);
    expect(out.replace(/<!-- -->/g, "")).toContain("12 de tus 15 favoritos");
  });
});

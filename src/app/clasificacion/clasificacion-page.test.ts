import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { RankingEntry, RankingsResult } from "@/lib/types";

// /clasificacion in the Retransmisión design (s22, final/clasificacion.html).
// The page against the real rankings is measured in e2e/clasificacion.spec.ts;
// here, what the production data never shows: no rankings at all (8.7,
// «Clasificación no disponible todavía»), and the page's structure with a
// small made-up ranking (one h1, the jump bar, the bands, «Ver del 6 al N»).

const data: { current: RankingsResult } = { current: { snapshotDate: null, divisions: [] } };
vi.mock("@/lib/queries/rankings", () => ({ getRankings: async () => data.current }));

const { default: ClasificacionPage } = await import("@/app/clasificacion/page");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

let id = 1;
function entry(name: string, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rankPosition: 1,
    isChampion: false,
    rankChange: null,
    fighterId: id++,
    fighterName: name,
    headshotUrl: null,
    nationality: "Brazil",
    nickname: null,
    wins: 10,
    losses: 1,
    draws: 0,
    ...extra,
  };
}

async function render(result: RankingsResult): Promise<string> {
  data.current = result;
  return renderToStaticMarkup(await ClasificacionPage());
}

describe("/clasificacion", () => {
  it("sin rankings: «Clasificación no disponible todavía», con su h1 y sin barra ni tarjetas (8.7)", async () => {
    const html = await render({ snapshotDate: null, divisions: [] });
    expect(texto(html)).toContain("Clasificación no disponible todavía");
    expect(texto(html)).toContain("Estamos recopilando los rankings oficiales de la UFC");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).not.toContain('aria-label="Divisiones"');
    expect(html).not.toContain('data-testid="ranking-card"');
    // The root clasificacion.css hangs from, and since 30-nov .no-watermark: the
    // avatar watermark is covered by the bands here and was downloaded for nothing.
    expect(html, "la raíz de la que cuelga clasificacion.css").toMatch(/^<div class="clasif no-watermark">/);
  });

  it("con rankings: un h1, la fecha, la barra, las dos bandas y «Ver del 6 al N» solo en listas de más de 5", async () => {
    const champion = entry("Joshua Van", { nickname: "The Fearless" });
    const html = await render({
      snapshotDate: "2026-11-25",
      divisions: [
        {
          division: "mens_pound_for_pound",
          label: "Libra por libra",
          champion: null,
          ranked: [{ ...champion }, entry("Ilia Topuria")],
        },
        {
          division: "flyweight",
          label: "Peso Mosca",
          champion,
          ranked: Array.from({ length: 8 }, (_, i) => entry(`Ana Nombre${i + 1}`, { rankChange: i === 2 ? 3 : null })),
        },
        {
          division: "womens_flyweight",
          label: "Peso Mosca (F)",
          champion: entry("Valentina Shevchenko"),
          ranked: [entry("Manon Fiorot", { losses: 0 })],
        },
      ],
    });
    const t = texto(html);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(t).toContain("actualizados el");
    expect(html).toContain('aria-label="Divisiones"');
    // clas-3: a caption at the head of each group, for the eye only, and the
    // list still has one item per division.
    const bar = /<nav aria-label="Divisiones"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
    expect([...bar.matchAll(/<span class="jump__g" aria-hidden="true">([^<]+)<\/span><a href="#([^"]+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["Libra por libra", "libra-por-libra"],
      ["Masculino", "peso-mosca"],
      ["Femenino", "peso-mosca-femenino"],
    ]);
    expect(bar.match(/<li/g)).toHaveLength(3);
    expect(bar.match(/data-group-start/g)).toHaveLength(2);
    // The headline from the data: the biggest climb.
    expect(t).toContain("Nombre3 sube 3 puestos, hasta el #3 del mosca");
    // Pound for pound: the champion's row says «Campeón · Mosca».
    expect(t).toMatch(/Campeón · Mosca/);
    expect(t).toContain("1 de los 2 lleva cinturón");
    // Women: «Campeona», and the unbeaten contender.
    expect(t).toContain("Campeona");
    expect(t).toContain("1 aspirante sigue invicta");
    // Only the 8-row list gets the phone button, aimed at its own list.
    expect(html.match(/class="more"/g)).toHaveLength(1);
    expect(t).toContain("Ver del 6 al 8");
    expect(html).toContain('aria-controls="peso-mosca-l"');
    expect(html).toContain('id="peso-mosca-l"');
    // Rows 6-8 are marked for the phone fold.
    expect(html.match(/rk--x/g)).toHaveLength(3);
    // Every rule of clasificacion.css hangs from .clasif, and no element wears
    // a bare «group»: Tailwind's utility of that name is on the /eventos cards,
    // and the page CSS stays loaded after a client-side navigation.
    expect(html).toMatch(/^<div class="clasif no-watermark">/);
    expect(html).not.toMatch(/class="group[ "]/);
    expect(html.match(/class="cl-group"/g)).toHaveLength(2);
  });
});

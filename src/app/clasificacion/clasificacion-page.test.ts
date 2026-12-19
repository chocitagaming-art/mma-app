import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { MetaRankings } from "@/lib/queries/rankings-meta";
import { RANKING_MODE_COOKIE } from "@/lib/ranking-mode";
import type { RankingEntry, RankingsResult } from "@/lib/types";

// /clasificacion in the Retransmisión design (s22, final/clasificacion.html).
// The page against the real rankings is measured in e2e/clasificacion.spec.ts;
// here, what the production data never shows: no rankings at all (8.7,
// «Clasificación no disponible todavía»), and the page's structure with a
// small made-up ranking (one h1, the jump bar, the bands, «Ver del 6 al N»).

const data: { current: RankingsResult } = { current: { snapshotDate: null, divisions: [] } };
vi.mock("@/lib/queries/rankings", () => ({ getRankings: async () => data.current }));
// [dat-1] The Meta ranking: null (the table missing, as in production on 15-dic)
// unless a test sets it.
const metaData: { current: MetaRankings | null } = { current: null };
vi.mock("@/lib/queries/rankings-meta", () => ({ getRankingsMeta: async () => metaData.current }));
// [dat-1] The ranking the visitor chose last (the switch's session cookie):
// none unless a test sets it.
const jar: { current: Record<string, string> } = { current: {} };
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name in jar.current ? { name, value: jar.current[name] } : undefined),
  }),
}));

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

async function render(
  result: RankingsResult,
  meta: MetaRankings | null = null,
  cookies: Record<string, string> = {},
): Promise<string> {
  data.current = result;
  metaData.current = meta;
  jar.current = cookies;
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

// [dat-1] The «Periodistas | Meta» switch (maqueta-pub/a.html, option A).
describe("/clasificacion con el ranking Meta", () => {
  const media = (): RankingsResult => ({
    snapshotDate: "2026-12-10",
    divisions: [
      { division: "mens_pound_for_pound", label: "Libra por libra", champion: null, ranked: [entry("Ilia Topuria")] },
      {
        division: "lightweight",
        label: "Peso Ligero",
        champion: entry("Justin Gaethje"),
        ranked: [entry("Ilia Topuria"), entry("Arman Tsarukyan")],
      },
    ],
  });
  const meta = (): MetaRankings => ({
    // Collected on the 15th; ufc.com says «Last updated: Saturday, Dec. 12».
    snapshotDate: "2026-12-15",
    updatedDate: "2026-12-12",
    divisions: [
      {
        division: "lightweight",
        label: "Peso Ligero",
        champion: entry("Justin Gaethje"),
        ranked: [entry("Diego Lopes", { rankChange: 999 }), entry("Ilia Topuria", { rankChange: -1 })],
      },
    ],
  });

  it("sin Meta (la tabla aún no existe): ni interruptor ni rastro, la página de siempre", async () => {
    const html = await render(media(), null);
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain("Periodistas");
    expect(html).not.toContain("data-modo");
    expect(html).not.toContain("clasif-panel");
    expect(html).toMatch(/^<div class="clasif no-watermark">/);
  });

  it("con Meta: el interruptor bajo el subtítulo, y se sirve el de periodistas con su libra por libra", async () => {
    const html = await render(media(), meta());
    const t = texto(html);
    expect(html).toMatch(/^<div class="clasif no-watermark" data-modo="media">/);
    expect(html).toContain('role="tablist" aria-label="Qué ranking ver"');
    const tabs = [...html.matchAll(/role="tab" aria-selected="(true|false)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]]);
    expect(tabs).toEqual([
      ["Periodistas", "true"],
      ["Meta", "false"],
    ]);
    // In the heading band: after the date line, before the headline.
    const header = /<section[^>]*class="band jaula[^"]* lh"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(header.indexOf('class="rotulo__m"')).toBeLessThan(header.indexOf('role="tablist"'));
    expect(header.indexOf('role="tablist"')).toBeLessThan(header.indexOf('class="meta-que"'));
    expect(header.indexOf('class="meta-que"')).toBeLessThan(header.indexOf("lh__t"));
    expect(t).toContain("El de siempre: lo votan periodistas de MMA. Trae el libra por libra.");
    expect(t).toContain("Rankings oficiales de la UFC · actualizados el");
    expect(html).toContain('id="p4p-t"'); // the P4P band's title
    expect(html).toContain('href="#libra-por-libra"');
    // The Meta's lists are not in the page: Lopes only in the notice.
    const sinAviso = html.replace(/<aside class="meta-aviso"[\s\S]*?<\/aside>/, "");
    expect(texto(sinAviso)).not.toContain("Diego Lopes");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });

  // [dat-1] The owner (15-dic) fears nobody presses the switch: in
  // «Periodistas», a line under the switch when the Meta has another #1.
  it("con otro nº1 en el Meta: el aviso bajo el interruptor, en español sencillo, con «Ver» al ligero del Meta", async () => {
    const html = await render(media(), meta());
    expect(html).toMatch(/^<div class="clasif no-watermark" data-modo="media">/);
    // 🪤 Juez de R2b (15-dic): above the switch it made the switch jump on
    // every press. In the heading band, after the switch's line, before the headline.
    const header = /<section[^>]*class="band jaula[^"]* lh"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(header.indexOf('class="meta-que"')).toBeGreaterThan(header.indexOf('role="tablist"'));
    expect(header.indexOf('<aside class="meta-aviso"')).toBeGreaterThan(header.indexOf('class="meta-que"'));
    expect(header.indexOf('<aside class="meta-aviso"')).toBeLessThan(header.indexOf("lh__t"));
    const aviso = /<aside class="meta-aviso"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
    expect(texto(aviso)).toBe("Novedad En el ranking Meta de la UFC, Diego Lopes ya es nº1 del ligero Ver");
    expect(aviso).toContain('href="#meta-peso-ligero"');
    expect(aviso).toContain('aria-label="Ver el peso ligero en el ranking Meta"');
  });

  it("varios nº1 distintos: uno solo, el más llamativo, y «y N más»", async () => {
    const m = media();
    m.divisions.push({ division: "heavyweight", label: "Peso Pesado", champion: null, ranked: [entry("Tom Aspinall")] });
    const mt = meta();
    mt.divisions.push({ division: "heavyweight", label: "Peso Pesado", champion: null, ranked: [entry("Otro Pesado")] });
    const html = await render(m, mt);
    const aviso = /<aside class="meta-aviso"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
    expect(texto(aviso)).toBe("Novedad En el ranking Meta de la UFC, Diego Lopes ya es nº1 del ligero, y hay otro nº1 en 1 división más Ver");
  });

  it("los mismos nº1, o ya en el Meta: sin aviso", async () => {
    const same = meta();
    same.divisions[0].ranked = [{ ...media().divisions[1].ranked[0] }];
    // Same fighter, by name (the made-up ids differ on each call).
    same.divisions[0].ranked[0].fighterId = null;
    const m = media();
    m.divisions[1].ranked[0].fighterId = null;
    expect(await render(m, same)).not.toContain("meta-aviso");
    expect(await render(media(), meta(), { [RANKING_MODE_COOKIE]: "meta" })).not.toContain("meta-aviso");
  });

  // 🪤 Juez de R2 (15-dic): the switch was remembered only in the tab's
  // sessionStorage, so on a reload (or typing /clasificacion again) the server
  // painted the journalists' (pound for pound included) and the page swapped
  // to the Meta when it hydrated. The choice now travels in a session cookie
  // and the server paints the Meta straight away.
  it("con el Meta elegido antes (su cookie), el servidor ya pinta el Meta: sin libra por libra ni el salto al hidratar", async () => {
    const html = await render(media(), meta(), { [RANKING_MODE_COOKIE]: "meta" });
    const t = texto(html);
    expect(html).toMatch(/^<div class="clasif no-watermark" data-modo="meta">/);
    const tabs = [...html.matchAll(/role="tab" aria-selected="(true|false)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]]);
    expect(tabs).toEqual([
      ["Periodistas", "false"],
      ["Meta", "true"],
    ]);
    expect(t).toContain("Ranking Meta de la UFC · actualizado el");
    // ufc.com's date, not the day we collected it.
    expect(t).toContain("Ranking Meta de la UFC · actualizado el 12 dic 2026");
    expect(t).not.toContain("15 dic 2026");
    expect(t).toContain("Lo calcula un modelo de la UFC");
    expect(t).toContain("Diego Lopes");
    expect(html).not.toContain('id="p4p-t"');
    expect(html).not.toContain('href="#libra-por-libra"');
    expect(html.match(/id="peso-ligero"/g)).toHaveLength(1);
  });

  it("una cookie con un valor raro no rompe nada: se sirve el de periodistas", async () => {
    const html = await render(media(), meta(), { [RANKING_MODE_COOKIE]: "otro" });
    expect(html).toMatch(/^<div class="clasif no-watermark" data-modo="media">/);
    expect(html).toContain('id="p4p-t"');
  });

  it("sin Meta, la cookie del Meta no cambia nada: la página de siempre", async () => {
    const html = await render(media(), null, { [RANKING_MODE_COOKIE]: "meta" });
    expect(html).toMatch(/^<div class="clasif no-watermark">/);
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain('id="p4p-t"');
  });
});

// [dat-5] «actualizados el 10 dic» (the day we collected it) while ufc.com
// updated the journalists' ranking on the 8th.
describe("/clasificacion · la fecha de Periodistas (dat-5)", () => {
  const periodistas = (updatedDate: string | null): RankingsResult => ({
    snapshotDate: "2026-12-10",
    updatedDate,
    divisions: [
      {
        division: "lightweight",
        label: "Peso Ligero",
        champion: entry("Justin Gaethje"),
        ranked: [entry("Arman Tsarukyan")],
      },
    ],
  });

  it("Periodistas: la fecha de ufc.com, no la del día en que se recogió", async () => {
    // getRankings turned «Last updated: Tuesday, Dec. 8» + snapshot 2026-12-10 into 2026-12-08.
    const t = texto(await render(periodistas("2026-12-08")));
    expect(t).toContain("Rankings oficiales de la UFC · actualizados el 8 dic 2026");
    expect(t).not.toContain("10 dic 2026");

    // The same with the switch (Meta present, Periodistas served first): the
    // Periodistas heading keeps ufc.com's date.
    const meta: MetaRankings = {
      snapshotDate: "2026-12-15",
      updatedDate: "2026-12-12",
      divisions: [
        { division: "lightweight", label: "Peso Ligero", champion: entry("Justin Gaethje"), ranked: [entry("Diego Lopes")] },
      ],
    };
    const both = texto(await render(periodistas("2026-12-08"), meta));
    expect(both).toContain("Periodistas");
    expect(both).toContain("Rankings oficiales de la UFC · actualizados el 8 dic 2026");
    expect(both).not.toContain("10 dic 2026");
  });

  it("sin texto de ufc.com (foto anterior a la migración 041): la fecha en que se recogió", async () => {
    const t = texto(await render(periodistas(null)));
    expect(t).toContain("Rankings oficiales de la UFC · actualizados el 10 dic 2026");
  });
});

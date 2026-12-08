import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// pc-orden (owner, option A «Retransmisión», 8-dic-2026): every fight page
// keeps the SAME slots in the SAME order; a slot without data disappears whole,
// it never moves. 1 face-off · 2 the key · 3 forecast · 4 video · 5 the fight ·
// 6 where it landed · 7 radar · 8 the full figures (folded on the phone only) ·
// 9 their fights against each other · 10 close.

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

function ordered(src: string, marks: string[]) {
  const at = marks.map((m) => {
    const i = src.indexOf(m);
    expect(i, `falta ${m}`).toBeGreaterThan(-1);
    return i;
  });
  expect([...at].sort((a, b) => a - b), `orden: ${marks.join(" → ")}`).toEqual(at);
}

describe("/fights/[id]: el orden fijo de huecos", () => {
  const page = leer("../app/fights/[id]/page.tsx");

  it("1 cara a cara → 2 clave → 3 pronóstico → 4 vídeo → 5 la pelea → 6 silueta → 7 radar → 8 cifras → 9 entre ellos → 10 cierre", () => {
    ordered(page, [
      "<FightPageFaceOff",
      // the real components, not the «HUECO n» comments (review of 8-dic-2026:
      // moving the JSX and leaving the comment behind stayed green). Slots 2,
      // 6 and 9 stream in <Suspense> (fight-slots.tsx, finding 2 of 8-dic).
      "<FightKeySlot",
      "<FrozenForecastBand",
      'id="video"',
      'id="pelicula"',
      "<FightSilhouetteSlot",
      'id="radar"',
      "<FoldOnPhone",
      "<RoundByRound",
      'id="estadisticas"',
      "<FightHeadToHeadSlot",
      "<FightOddsLine",
      "<FightClose",
    ]);
  });

  it("«Casas y modelo» congelado sube al hueco 3 también en el combate pasado", () => {
    const radar = page.indexOf('id="radar"');
    expect(page.indexOf("<FrozenForecastBand")).toBeLessThan(page.indexOf('id="video"'));
    expect(page.lastIndexOf("<FrozenForecastBand")).toBeLessThan(radar);
  });

  // Integration (pc-orden + pc-pelicula): the grip table always lives in the
  // folded figures, inside the stats; «La pelea» carries the grip as bands.
  it("la tabla del agarre va a las cifras, dentro de las estadísticas", () => {
    const fold = page.slice(page.indexOf("<FoldOnPhone"), page.indexOf("</FoldOnPhone>"));
    expect(fold).toContain("<GripTable");
    expect(fold.indexOf("<GripTable")).toBeGreaterThan(fold.indexOf('id="estadisticas"'));
    expect(page).not.toMatch(/<FightGrip/);
  });

  it("los jueces van en placas: fuera FightOfficials", () => {
    expect(page).not.toContain("FightOfficials");
    expect(page).toContain("<JudgePlates");
  });

  it("la barra fija estrecha está en la página", () => {
    expect(page).toContain("<FightStickyBar");
  });
});

describe("FightClose: el cierre, con sus salidas", () => {
  const close = leer("../components/fight/fight-close.tsx");

  it("la cartelera de esa noche y «Compararlos hoy», como botones", () => {
    expect(close).toContain('className="btn btn--go"');
    expect(close).toContain('className="btn btn--line"');
    expect(close).toContain("/enfrentamiento?red=");
    expect(close).toContain("/eventos/");
  });
});

describe("FoldOnPhone: plegado SOLO en el móvil", () => {
  const fold = leer("../components/fight/fold-on-phone.tsx");
  const css = leer("../app/combate-marco.css");

  it("un botón de verdad, con aria-expanded y aria-controls", () => {
    expect(fold).toMatch(/<button[\s\S]*aria-expanded=\{open\}/);
    expect(fold).toContain("aria-controls={");
  });

  it("en el ordenador el contenido siempre se ve y el botón no", () => {
    expect(css).toMatch(/@media \(width >= 768px\)\{[^}]*\.fold__go\{display:none\}/);
    expect(css).toMatch(/\.fold:not\(\[data-open="true"\]\) \.fold__in\{display:none\}/);
  });
});

describe("FightStickyBar: la barra fija", () => {
  const bar = leer("../components/fight/fight-sticky-bar.tsx");
  const css = leer("../app/combate-marco.css");

  it("se coloca debajo de la cabecera de la web, nunca encima", () => {
    expect(css).toMatch(/\.mini\{position:fixed;[^}]*top:var\(--site-header-height,65px\)/);
  });

  it("respeta prefers-reduced-motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.mini\{transition:none\}\}/);
  });

  it("aparece cuando el cara a cara se ha ido por arriba (IntersectionObserver)", () => {
    expect(bar).toContain("IntersectionObserver");
    expect(bar).toContain("[data-face-off]");
  });
});

describe("/enfrentamiento: el mismo orden", () => {
  const client = leer("../components/matchup-client.tsx");
  const page = leer("../app/enfrentamiento/page.tsx");

  it("0 buscador → 1 cara a cara → 2 clave → 3 predicción → 6 silueta → 7 radar → 8 comparativa → 9 previos", () => {
    ordered(client, [
      'className="pick',
      "<FaceOff",
      "<FightKeyBand",
      'id="prediccion"',
      "<FightSilhouetteBand",
      'id="radar"',
      'id="comparativa"',
      'id="previos"',
    ]);
  });

  it("el radar nuevo, con los percentiles del servidor", () => {
    expect(page).toContain("getSkillRadarEntries");
    expect(page).toContain("buildFightRadar");
    expect(client).toContain("<SkillRadar ");
  });

  it("la comparativa de medias se pliega en el móvil", () => {
    const at = client.indexOf('id="comparativa"');
    expect(client.lastIndexOf("<FoldOnPhone", at)).toBeGreaterThan(client.indexOf('id="radar"'));
  });

  it("el marcador del cara a cara lleva a #previos y «Ver la pelea» es un botón-placa", () => {
    expect(client).toContain('href="#previos"');
    // The rows are the fight page's (HeadToHeadMeetings): its «Ver la pelea» is the button-plate.
    expect(client).toContain("<HeadToHeadMeetings");
    expect(leer("../components/fight/fight-head-to-head.tsx")).toMatch(/className="btn btn--go hd__go"/);
  });
});

describe("hueco 7 · «Quién es mejor en qué» (option A)", () => {
  for (const [name, src] of [
    ["/fights/[id]", leer("../app/fights/[id]/page.tsx")],
    ["/enfrentamiento", leer("../components/matchup-client.tsx")],
  ] as const) {
    it(`${name}: the radar on a cage band, titled «Quién es mejor en qué»`, () => {
      const at = src.indexOf('id="radar"');
      expect(at).toBeGreaterThan(-1);
      expect(src.lastIndexOf("<JaulaBand", at)).toBeGreaterThan(src.lastIndexOf("HUECO 7", at));
      expect(src.slice(at, at + 400)).toContain('title="Quién es mejor en qué"');
    });
  }
});

// e2e at 375 (/fights/14232, «Ver la cartelera de UFC Fight Night …»): the
// close's long button pushed the page 38 px wide. On the phone it wraps.
describe("hueco 10 · el cierre no desborda en el móvil", () => {
  const css = leer("../app/combate-marco.css");
  it("los botones del cierre parten línea y pueden encoger por debajo de su texto", () => {
    const phone = /@media \(max-width:767px\)\{([^@]*?)\}\s*$/m.exec(css.slice(css.indexOf(".cierre__acts{")))?.[1] ?? "";
    expect(phone).toMatch(/\.cierre__acts \.btn\{[^}]*white-space:normal/);
    expect(phone).toMatch(/\.cierre__acts \.btn\{[^}]*min-width:0/);
  });
});

// Review of 8-dic-2026 (/fights/4573): «TOCA PARA VER» came out in IBM Plex
// Mono inside slot 4. On the fight page only (the /en-vivo poster is not
// touched), the hint takes the template's label letter.
describe("hueco 4 · el rótulo del reproductor con la letra de la plantilla", () => {
  const css = leer("../app/combate-marco.css");
  const poster = leer("../components/playback/poster-art.tsx");
  it("el aviso del póster lleva su asa y, en #video, la letra de rótulo (no monoespaciada)", () => {
    expect(poster).toMatch(/data-poster-hint=""/);
    expect(css).toMatch(/#video \[data-poster-hint\]\{[^}]*font-family:var\(--f-display\)/);
  });
});

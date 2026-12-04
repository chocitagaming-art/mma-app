import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// d-5 · «La película del combate» drawn in (final/pelea.html, drawFilm(true)).
// vitest runs in node, so the motion is checked on the SOURCE: the contract the
// owner chose (1100 ms, that curve, once, on entering the screen) and the
// hydration rules (server paints the final picture, nothing random in render).

const leer = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const island = leer("../components/fight/film-chart-interactive.tsx");
const film = leer("../components/fight/fight-timeline.tsx");
const css = leer("../app/retransmision.css");

describe("d-5 · la película se dibuja al entrar en pantalla", () => {
  it("WAAPI, 1100 ms, cubic-bezier(0.16,1,0.3,1), scaleX 0 → 1 y opacidad .2 → 1 (la receta de la maqueta)", () => {
    expect(island).toMatch(/const DRAW_MS = 1100;/);
    expect(island).toContain('const DRAW_EASING = "cubic-bezier(0.16,1,0.3,1)";');
    expect(island).toMatch(/\{ transform: "scaleX\(0\)", opacity: 0\.2 \}/);
    expect(island).toMatch(/\{ transform: "scaleX\(1\)", opacity: 1 \}/);
    expect(island).toMatch(/\.animate\(/);
  });

  it("una sola vez, con IntersectionObserver, y nada con prefers-reduced-motion", () => {
    expect(island).toContain("new IntersectionObserver(");
    expect(island).toContain("io.disconnect()");
    expect(island).toContain("(prefers-reduced-motion: reduce)");
  });

  it("🪤 nunca una animación en pausa ni con fill: las e2e esperan a `animation.finished`", () => {
    expect(island).not.toMatch(/\.pause\(\)/);
    expect(island).not.toMatch(/fill:\s*"/);
  });

  it("el servidor pinta las líneas enteras: el grupo animado nace sin transform ni opacidad", () => {
    expect(film).toContain('className="film__lines"');
    expect(film).toMatch(/style=\{\{ transformBox: "view-box", transformOrigin: `\$\{layout\.pad\.left\}px 0` \}\}/);
    // The island adds no random or clock value to the markup.
    expect(island).not.toMatch(/Math\.random|Date\.now|new Date/);
  });

  it("la isla envuelve los dos lienzos de la ficha; la compacta de /en-vivo sigue quieta", () => {
    expect(film).toContain("{renderInteractive(FULL)}");
    expect(film).toContain("{renderInteractive(NARROW)}");
    expect(film).toContain("{renderChart(COMPACT)}");
  });

  it("la etiqueta se alcanza con el teclado (foco + flechas) y la oye un lector de pantalla", () => {
    expect(island).toContain("tabIndex={stops.length > 0 ? 0 : undefined}");
    expect(island).toContain("onKeyDown=");
    expect(island).toContain('aria-live="polite"');
  });

  it("el CSS vive en su bloque «d-5 film animation», no en el §17 del radar", () => {
    const at = css.indexOf("/* d-5 film animation");
    expect(at).toBeGreaterThan(-1);
    expect(css.indexOf(".film__note{")).toBeLessThan(at);
    const block = css.slice(at, css.indexOf("/* the grip */", at));
    expect(block).toContain(".film__tip{");
    expect(block).not.toContain(".rdr");
  });
});

describe("d-5 · en el móvil los apellidos de la cabecera se leen enteros", () => {
  const at = css.indexOf("/* d-5 film animation");
  const block = css.slice(at, css.indexOf("/* the grip */", at));

  it("por debajo de 640 px el nombre puede partirse en dos líneas y ya no lleva puntos suspensivos", () => {
    const phone = block.slice(block.indexOf("@media (max-width:639px)"));
    expect(phone).toMatch(/\.film__nm\{[^}]*white-space:normal/);
    expect(phone).toMatch(/\.film__nm\{[^}]*text-overflow:clip/);
    expect(phone).toMatch(/\.film__nm\{[^}]*overflow-wrap:anywhere/);
    expect(phone).toMatch(/\.film__nm\{[^}]*font-size:clamp\(/);
  });

  it("la regla móvil del nombre cuelga de .film__tx: la tira del directo (live-film, sin .film__tx) no hereda su tamaño", () => {
    const phone = block.slice(block.indexOf("@media (max-width:639px)"));
    // every phone rule on the name or its figure must be scoped to the card header
    expect(phone).toMatch(/\.film__tx > \.film__nm\{[^}]*font-size:clamp\(/);
    expect(phone).toMatch(/\.film__tx > \.film__num\{/);
    // a rule that STARTS with the bare class (line start or right after a brace) is unscoped
    expect(phone).not.toMatch(/(^|[{}])\s*\.film__nm\{/m);
    expect(phone).not.toMatch(/(^|[{}])\s*\.film__num\{/m);
    // the live strip really has no .film__tx, so the scoped rule cannot reach it
    expect(leer("../components/live/live-film.tsx")).not.toContain("film__tx");
  });

  it("el nombre va encima de su cifra (la regla estrecha de la maqueta)", () => {
    expect(film.match(/<span className="film__tx">/g)).toHaveLength(2);
    expect(block).toContain(".film__tx{display:contents}");
    expect(block).toMatch(/\.film__tx\{display:flex;flex-direction:column/);
  });
});

// d-14 (3-dic-2026) · the film of /fights is now fight-film-chart.tsx (mock-up
// final/v2/directo.html). It keeps d-5 through the SAME island: the owner's
// draw (1100 ms, once, still with reduced motion) on its own group
// '.pfilm__lines', and the phone rule that lets «Prochazka» read whole, now on
// '.pfilm__tx'. /en-vivo (live-film.tsx) stays out of both.
describe("d-14 · la película de la ficha conserva d-5", () => {
  const chart = leer("../components/fight/fight-film-chart.tsx");
  const ficha = leer("../components/fight/fight-film.tsx");
  const live = leer("../components/live/live-film.tsx");
  const at = css.indexOf("/* d-14 · la película de la ficha");
  const pfilm = css.slice(at, css.indexOf("/* fin d-14", at));

  it("fight-film-chart pasa drawSelector '.pfilm__lines' y su grupo nace sin transform ni opacidad", () => {
    expect(chart).toContain('drawSelector=".pfilm__lines"');
    expect(chart).toContain('className="pfilm__lines"');
    expect(chart).toMatch(/style=\{\{ transformBox: "view-box", transformOrigin: `\$\{plot\.left\}px 0` \}\}/);
    // never the old group: the default selector of the island must not match it
    expect(chart).not.toMatch(/["'.]film__lines/);
    expect(chart).not.toMatch(/Math\.random|Date\.now|new Date/);
  });

  it("la isla dibuja el grupo que le pasan; sin drawSelector, el de FightTimeline", () => {
    expect(island).toContain('drawSelector = ".film__lines"');
    expect(island).toMatch(/querySelectorAll<SVGGElement>\(selector\)/);
    expect(island).toContain("drawTarget(root, drawSelector)");
    expect(island).toMatch(/\}, \[drawSelector\]\);/);
  });

  it("1100 ms, una vez y nada con reduced-motion: la misma receta, y el pulso del final es de UNA iteración", () => {
    expect(island).toMatch(/const DRAW_MS = 1100;/);
    expect(island).toContain("io.disconnect()");
    expect(island).toContain("(prefers-reduced-motion: reduce)");
    expect(at, "falta el bloque CSS d-14 en retransmision.css").toBeGreaterThan(-1);
    expect(pfilm).toMatch(/animation:pfilm-pulse 300ms var\(--ease-out\) 1\}/);
    expect(pfilm).not.toMatch(/infinite/);
    expect(pfilm).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.pfilm__head \.pfilm__pulse\{animation:none\}\}/);
    // what moves lives inside no-preference
    const moving = pfilm.slice(pfilm.indexOf("@media (prefers-reduced-motion:no-preference)"));
    expect(moving.indexOf("animation:pfilm-pulse")).toBeGreaterThan(-1);
  });

  it(".pfilm__tx en el móvil: por debajo de 640 px el apellido va encima de su cifra (disposición de d-15) y sin «…»", () => {
    expect(ficha.match(/<span className="pfilm__tx">/g)).toHaveLength(2);
    const phone = pfilm.slice(pfilm.indexOf("@media (width < 640px)"));
    expect(pfilm.indexOf("@media (width < 640px)"), "falta la regla móvil del marcador").toBeGreaterThan(-1);
    expect(phone).toMatch(/\.pfilm__tx\{display:contents\}/);
    expect(phone).toMatch(/grid-template-areas:"nm nm nm" "av mk num"/);
    expect(phone).toMatch(/\.pfilm__nm\{[^}]*white-space:normal/);
    expect(phone).toMatch(/\.pfilm__nm\{[^}]*text-overflow:clip/);
    expect(phone).toMatch(/\.pfilm__nm\{[^}]*overflow-wrap:anywhere/);
  });

  it("live-film.tsx sigue sin 'film__tx' y no toca nada de la película de la ficha", () => {
    expect(live).not.toContain("film__tx");
    expect(live).not.toContain("pfilm");
    expect(live).not.toContain("drawSelector");
  });
});

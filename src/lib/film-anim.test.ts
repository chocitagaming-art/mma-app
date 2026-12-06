import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// d-5 · «La película del combate» drawn in (final/pelea.html, drawFilm(true)).
// vitest runs in node, so the motion is checked on the SOURCE: the contract the
// owner chose (1100 ms, that curve, once, on entering the screen) and the
// hydration rules (server paints the final picture, nothing random in render).

const leer = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const island = leer("../components/fight/film-chart-interactive.tsx");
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

  it("el servidor pinta las líneas enteras: la isla no mete nada aleatorio ni de reloj", () => {
    // The group it animates is born without transform or opacity: see the d-14
    // block below (fight-film-chart.tsx, '.pfilm__lines').
    expect(island).not.toMatch(/Math\.random|Date\.now|new Date/);
  });

  it("la etiqueta se alcanza con el teclado (foco + flechas) y la oye un lector de pantalla", () => {
    expect(island).toContain("tabIndex={stops.length > 0 ? 0 : undefined}");
    expect(island).toContain("onKeyDown=");
    expect(island).toContain('aria-live="polite"');
  });

  it("el CSS vive en su bloque «d-5 film animation», no en el §17 del radar", () => {
    const at = css.indexOf("/* d-5 film animation");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("/* the grip */", at));
    expect(block).toContain(".film__tip{");
    expect(block).not.toContain(".rdr");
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
    expect(chart).not.toMatch(/["'.]film__lines\b/);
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

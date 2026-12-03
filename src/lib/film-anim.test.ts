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

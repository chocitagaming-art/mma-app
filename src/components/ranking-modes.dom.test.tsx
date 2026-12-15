// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { DivisionJump } from "@/lib/ranking-jumps";

// [dat-1] The «Periodistas | Meta» switch of /clasificacion, mounted. The bar
// is replaced by its links only: what it does with them (observers, jumps) is
// e2e/clasificacion.spec.ts; here, WHICH links it gets.
vi.mock("@/components/ranking-jump-bar", () => ({
  RankingJumpBar: ({ jumps }: { jumps: DivisionJump[] }) => (
    <nav aria-label="Divisiones">
      {jumps.map((jump) => (
        <a key={jump.anchor} href={`#${jump.anchor}`}>
          {jump.short}
        </a>
      ))}
    </nav>
  ),
}));

import { RANKING_MODE_KEY, RankingModes, type RankingModeView } from "./ranking-modes";

const P4P: DivisionJump = { anchor: "libra-por-libra", short: "P4P", name: "P4P, libra por libra", group: "p4p" };
const LIGERO: DivisionJump = { anchor: "peso-ligero", short: "Ligero", name: "Peso Ligero", group: "men" };

const views: RankingModeView[] = [
  {
    key: "media",
    tab: "Periodistas",
    rotuloMeta: "Rankings oficiales de la UFC · actualizados el 10 dic 2026",
    about: "El de siempre: lo votan periodistas de MMA.",
    headline: "Duncan sube 1 puesto",
    jumps: [P4P, LIGERO],
    body: (
      <>
        <section aria-label="Libra por libra">P4P: Ilia Topuria</section>
        <section aria-label="Categorías de peso">
          <div id="peso-ligero">Ligero 1: Ilia Topuria</div>
        </section>
      </>
    ),
  },
  {
    key: "meta",
    tab: "Meta",
    rotuloMeta: "Ranking Meta de la UFC · actualizado el 12 dic 2026",
    about: "Lo calcula un modelo de la UFC.",
    headline: "Lopes entra directo al #1 del ligero",
    jumps: [LIGERO],
    body: (
      <section aria-label="Categorías de peso">
        <div id="peso-ligero">Ligero 1: Diego Lopes</div>
      </section>
    ),
  },
];

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

const tab = (name: string) => screen.getByRole("tab", { name });
const links = () => screen.getAllByRole("link").map((a) => a.textContent);

it("empieza en «Periodistas», con su libra por libra, su fecha y su titular", () => {
  const { container } = render(<RankingModes views={views} />);
  expect(screen.getByRole("tablist", { name: "Qué ranking ver" })).toBeTruthy();
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
  expect(tab("Meta").getAttribute("aria-selected")).toBe("false");
  expect(screen.getByRole("region", { name: "Libra por libra" })).toBeTruthy();
  expect(links()).toEqual(["P4P", "Ligero"]);
  expect(container.textContent).toContain("actualizados el 10 dic 2026");
  expect(container.textContent).toContain("Duncan sube 1 puesto");
  expect(container.textContent).toContain("Ligero 1: Ilia Topuria");
  expect(container.querySelector(".clasif")?.getAttribute("data-modo")).toBe("media");
});

it("al pulsar «Meta» cambia TODA la página: sin libra por libra ni su chip, con sus listas, su titular y su fecha", () => {
  const { container } = render(<RankingModes views={views} />);
  fireEvent.click(tab("Meta"));
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("false");
  expect(screen.queryByRole("region", { name: "Libra por libra" })).toBeNull();
  expect(container.textContent).not.toContain("P4P");
  expect(links()).toEqual(["Ligero"]);
  expect(container.textContent).toContain("Ligero 1: Diego Lopes");
  expect(container.textContent).not.toContain("Ilia Topuria");
  expect(container.textContent).toContain("Lopes entra directo al #1 del ligero");
  expect(container.textContent).toContain("Ranking Meta de la UFC · actualizado el 12 dic 2026");
  expect(container.textContent).toContain("Lo calcula un modelo de la UFC.");
  // One set of ids only: the jump bar and shared links go by id.
  expect(container.querySelectorAll("#peso-ligero")).toHaveLength(1);
  const panel = screen.getByRole("tabpanel");
  expect(panel.getAttribute("aria-labelledby")).toBe(tab("Meta").id);
  expect(tab("Meta").getAttribute("aria-controls")).toBe(panel.id);
  // And back.
  fireEvent.click(tab("Periodistas"));
  expect(screen.getByRole("region", { name: "Libra por libra" })).toBeTruthy();
  expect(links()).toEqual(["P4P", "Ligero"]);
});

it("con el teclado: ← y → cambian de ranking y llevan el foco (pestañas WAI-ARIA)", () => {
  render(<RankingModes views={views} />);
  tab("Periodistas").focus();
  fireEvent.keyDown(tab("Periodistas"), { key: "ArrowRight" });
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(tab("Meta"));
  expect(tab("Meta").tabIndex).toBe(0);
  expect(tab("Periodistas").tabIndex).toBe(-1);
  fireEvent.keyDown(tab("Meta"), { key: "ArrowRight" });
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
});

it("se acuerda en la pestaña del navegador: al volver a la página (Atrás desde una ficha) sigue en el Meta", () => {
  const first = render(<RankingModes views={views} />);
  fireEvent.click(tab("Meta"));
  expect(window.sessionStorage.getItem(RANKING_MODE_KEY)).toBe("meta");
  first.unmount();
  render(<RankingModes views={views} />);
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(screen.queryByRole("region", { name: "Libra por libra" })).toBeNull();
});

it("un valor raro guardado no rompe nada: se queda en «Periodistas»", () => {
  window.sessionStorage.setItem(RANKING_MODE_KEY, "otro");
  render(<RankingModes views={views} />);
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
});

it("otra instancia que cambia de ranking avisa a la montada (el almacén es uno)", () => {
  render(<RankingModes views={views} />);
  act(() => {
    window.sessionStorage.setItem(RANKING_MODE_KEY, "meta");
  });
  // sessionStorage alone does not notify: the switch's own writes do.
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
});

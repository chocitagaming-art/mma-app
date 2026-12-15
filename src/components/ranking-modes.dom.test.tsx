// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DivisionJump } from "@/lib/ranking-jumps";

// [dat-1] The «Periodistas | Meta» switch of /clasificacion, mounted. The bar
// is replaced by its links only: what it does with them (observers, jumps) is
// e2e/clasificacion.spec.ts; here, WHICH links it gets.
vi.mock("@/components/ranking-jump-bar", () => ({
  RankingJumpBar: ({ jumps, anchorPrefix, restHash }: { jumps: DivisionJump[]; anchorPrefix?: string; restHash?: string }) => (
    <nav aria-label="Divisiones" data-prefix={anchorPrefix} data-rest={restHash}>
      {jumps.map((jump) => (
        <a key={jump.anchor} href={`#${jump.anchor}`}>
          {jump.short}
        </a>
      ))}
    </nav>
  ),
}));

import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

import { RANKING_MODE_COOKIE } from "@/lib/ranking-mode";

import { forgetRankingModeForTests, RankingModes, type RankingModeView } from "./ranking-modes";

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
        <section id="libra-por-libra" aria-label="Libra por libra">
          P4P: Ilia Topuria
        </section>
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
        <div id="peso-ligero">
          <h3 tabIndex={-1} data-jump-heading="">
            Peso Ligero
          </h3>
          Ligero 1: Diego Lopes
        </div>
      </section>
    ),
  },
];

// [dat-1] The notice under the switch in «Periodistas» (owner, 15-dic), as page.tsx
// builds it from the data.
const withNotice: RankingModeView[] = [
  {
    ...views[0],
    notice: {
      body: (
        <>
          En el ranking Meta de la UFC, <b>Diego Lopes</b> ya es nº1 del ligero, y hay otro nº1 en 5 divisiones más
        </>
      ),
      to: "meta",
      anchor: "peso-ligero",
      label: "Ver el peso ligero en el ranking Meta",
    },
  },
  views[1],
];

// Each test is a fresh page load at /clasificacion (the cookie's path), with no
// cookie and nothing clicked yet.
function clearCookie(): void {
  document.cookie = `${RANKING_MODE_COOKIE}=; path=/clasificacion; max-age=0`;
}
beforeEach(() => {
  window.history.replaceState(null, "", "/clasificacion");
  clearCookie();
  forgetRankingModeForTests();
});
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

it("se acuerda: al volver a la página (Atrás desde una ficha) sigue en el Meta, y lo apunta en su cookie de sesión", () => {
  const first = render(<RankingModes views={views} />);
  fireEvent.click(tab("Meta"));
  expect(document.cookie).toContain(`${RANKING_MODE_COOKIE}=meta`);
  first.unmount();
  // Back restores the server's old payload (initial «media»): the click wins.
  render(<RankingModes views={views} initial="media" />);
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(screen.queryByRole("region", { name: "Libra por libra" })).toBeNull();
});

// 🪤 Juez de R2 (15-dic): on a reload with the Meta remembered, the server
// painted the journalists' and the page jumped to the Meta when it hydrated.
it("al recargar con el Meta elegido, el servidor pinta el Meta y al hidratar no cambia nada", async () => {
  document.cookie = `${RANKING_MODE_COOKIE}=meta; path=/clasificacion`;
  const html = renderToString(<RankingModes views={views} initial="meta" />);
  expect(html).toContain('data-modo="meta"');
  expect(html).not.toContain("Libra por libra");

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  const painted = container.querySelector('[data-modo="meta"]');
  const recoverable = vi.fn();
  const root = hydrateRoot(container, <RankingModes views={views} initial="meta" />, {
    onRecoverableError: recoverable,
  });
  await act(async () => {});
  expect(recoverable).not.toHaveBeenCalled();
  // The same element the server sent, not a new tree: nothing was swapped.
  expect(container.querySelector(".clasif")).toBe(painted);
  expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Meta");
  expect(container.textContent).toContain("Ligero 1: Diego Lopes");
  act(() => root.unmount());
  container.remove();
});

it("una cookie con un valor raro no rompe nada: se queda en lo que pintó el servidor", () => {
  document.cookie = `${RANKING_MODE_COOKIE}=otro; path=/clasificacion`;
  render(<RankingModes views={views} />);
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
});

it("la cookie cambiada desde otra pestaña no le da la vuelta a esta mientras se lee", () => {
  render(<RankingModes views={views} />);
  fireEvent.click(tab("Periodistas"));
  act(() => {
    document.cookie = `${RANKING_MODE_COOKIE}=meta; path=/clasificacion`;
  });
  fireEvent.keyDown(tab("Periodistas"), { key: "Home" });
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
});

it("con las cookies bloqueadas el interruptor funciona igual (solo no se recuerda al recargar)", () => {
  const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => "",
    set: () => {
      throw new Error("SecurityError: cookies bloqueadas");
    },
  });
  try {
    render(<RankingModes views={views} />);
    fireEvent.click(tab("Meta"));
    expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("region", { name: "Libra por libra" })).toBeNull();
  } finally {
    delete (document as { cookie?: string }).cookie;
    if (!Object.getOwnPropertyDescriptor(Document.prototype, "cookie") && descriptor) {
      Object.defineProperty(Document.prototype, "cookie", descriptor);
    }
  }
});

// ── [dat-1] The direct link and the notice (owner, 15-dic) ──────────────────
// /clasificacion#meta opens the Meta; #meta-peso-ligero its lightweight card;
// with the Meta on screen, #libra-por-libra goes back to «Periodistas»; the
// switch keeps the address in step (replaceState, no jump); and in
// «Periodistas» a notice says when the Meta has a different #1, with «Ver».

const scrolled: string[] = [];
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

function at(hash: string): void {
  window.history.replaceState(null, "", `/clasificacion${hash}`);
}

it("/clasificacion#meta abre en el Meta, y lo recuerda en su cookie", async () => {
  at("#meta");
  render(<RankingModes views={views} />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(screen.queryByRole("region", { name: "Libra por libra" })).toBeNull();
  expect(document.cookie).toContain(`${RANKING_MODE_COOKIE}=meta`);
  expect(scrolled).toEqual([]);
});

it("/clasificacion#meta-peso-ligero abre el Meta y va a su ligero", async () => {
  at("#meta-peso-ligero");
  const { container } = render(<RankingModes views={views} />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(container.textContent).toContain("Ligero 1: Diego Lopes");
  expect(scrolled).toEqual(["peso-ligero"]);
});

it("ya en el Meta (su cookie), #meta-peso-ligero va igual a su ligero", async () => {
  at("#meta-peso-ligero");
  render(<RankingModes views={views} initial="meta" />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(scrolled).toEqual(["peso-ligero"]);
});

it("con el Meta recordado, un enlace a #libra-por-libra pasa a «Periodistas» y llega a su ancla", async () => {
  at("#libra-por-libra");
  render(<RankingModes views={views} initial="meta" />);
  await act(async () => {});
  expect(tab("Periodistas").getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("region", { name: "Libra por libra" })).toBeTruthy();
  expect(scrolled).toEqual(["libra-por-libra"]);
  expect(document.cookie).toContain(`${RANKING_MODE_COOKIE}=media`);
});

it("un ancla que el ranking en pantalla ya tiene no cambia de ranking (es el salto del navegador)", async () => {
  at("#peso-ligero");
  render(<RankingModes views={views} initial="meta" />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(scrolled).toEqual([]);
});

it("al pulsar el interruptor, la dirección dice el ranking (#meta, y sin hash en «Periodistas»), sin saltar y sin apilar historial", () => {
  render(<RankingModes views={views} />);
  const before = window.history.length;
  window.history.replaceState({ __NA: true }, "", "/clasificacion");
  fireEvent.click(tab("Meta"));
  expect(window.location.hash).toBe("#meta");
  expect(window.history.state).toEqual({ __NA: true });
  fireEvent.click(tab("Periodistas"));
  expect(window.location.hash).toBe("");
  expect(window.location.pathname).toBe("/clasificacion");
  fireEvent.keyDown(tab("Periodistas"), { key: "ArrowRight" });
  expect(window.location.hash).toBe("#meta");
  expect(window.history.length).toBe(before);
  expect(scrolled).toEqual([]);
});

// Codex (15-dic): the Meta's bar left #peso-ligero, which, shared, opened the
// journalists' lightweight. Each bar is told its ranking's address.
it("la barra de cada ranking escribe su dirección: #peso-ligero en «Periodistas», #meta-peso-ligero en el Meta", () => {
  render(<RankingModes views={views} />);
  const nav = () => screen.getByRole("navigation", { name: "Divisiones" });
  expect(nav().getAttribute("data-prefix")).toBe("#");
  expect(nav().getAttribute("data-rest")).toBe("");
  fireEvent.click(tab("Meta"));
  expect(nav().getAttribute("data-prefix")).toBe("#meta-");
  expect(nav().getAttribute("data-rest")).toBe("#meta");
});

it("un #meta escrito luego en la dirección (hashchange) también cambia al Meta", async () => {
  render(<RankingModes views={views} />);
  await act(async () => {
    at("#meta-peso-ligero");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(scrolled).toEqual(["peso-ligero"]);
});

it("al volver Atrás a la página con #meta-peso-ligero no la arrastra otra vez a la tarjeta", async () => {
  at("#meta-peso-ligero");
  const first = render(<RankingModes views={views} />);
  await act(async () => {});
  expect(scrolled).toEqual(["peso-ligero"]);
  first.unmount();
  // Back: the browser's popstate, then Next mounts the page again.
  window.dispatchEvent(new PopStateEvent("popstate"));
  render(<RankingModes views={views} />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(scrolled).toEqual(["peso-ligero"]);
});

// Codex (15-dic): out of /clasificacion by an internal link (Next's <Link>,
// same document), and back by a NEW link to #meta-peso-ligero: the Meta came
// on but the page stayed where Next left it, because only the document's
// first mount could land. A new link is not a Back: it lands.
it("tras salir con un enlace interno, un enlace nuevo a #meta-peso-ligero sí baja a la tarjeta", async () => {
  const first = render(<RankingModes views={views} />);
  await act(async () => {});
  // A click on a link elsewhere (the fighter's), then the page goes.
  const out = document.createElement("a");
  out.href = "/fighters/1";
  out.addEventListener("click", (event) => event.preventDefault());
  document.body.appendChild(out);
  fireEvent.click(out);
  out.remove();
  first.unmount();
  // A Back on the way (another page's history) does not count: the new link's click wins.
  window.dispatchEvent(new PopStateEvent("popstate"));
  const link = document.createElement("a");
  link.href = "/clasificacion#meta-peso-ligero";
  link.addEventListener("click", (event) => event.preventDefault());
  document.body.appendChild(link);
  fireEvent.click(link);
  link.remove();
  at("#meta-peso-ligero");
  render(<RankingModes views={views} />);
  await act(async () => {});
  expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
  expect(scrolled).toEqual(["peso-ligero"]);
});

describe("el aviso del Meta, bajo el interruptor en «Periodistas»", () => {
  const aviso = () => screen.queryByRole("complementary", { name: "Novedad en el ranking Meta" });

  it("en «Periodistas» se ve, con su «Ver» al ligero del Meta", () => {
    render(<RankingModes views={withNotice} />);
    expect(aviso()?.textContent).toContain("En el ranking Meta de la UFC, Diego Lopes ya es nº1 del ligero, y hay otro nº1 en 5 divisiones más");
    const ver = screen.getByRole("link", { name: "Ver el peso ligero en el ranking Meta" });
    expect(ver.textContent).toContain("Ver");
    expect(ver.getAttribute("href")).toBe("#meta-peso-ligero");
  });

  // 🪤 Juez de R2b (15-dic): above the switch it pushed the switch 59 px down
  // in «Periodistas» and up again in «Meta», under the finger that had just
  // pressed it. Below the switch and its line, before the headline: nothing
  // above the switch changes with the ranking.
  it("va debajo del interruptor y de su línea, antes del titular: nada encima del interruptor cambia", () => {
    const { container } = render(<RankingModes views={withNotice} />);
    const switchEl = screen.getByRole("tablist", { name: "Qué ranking ver" });
    const about = container.querySelector(".meta-que")!;
    const headline = container.querySelector(".lh__t")!;
    const notice = aviso()!;
    expect(switchEl.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(about.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice.compareDocumentPosition(headline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What precedes the switch is the same markup in both rankings but for the date line.
    const before = () => {
      const header = container.querySelector(".lh")!;
      const html = header.innerHTML;
      return html.slice(0, html.indexOf('role="tablist"')).replace(/<p class="rotulo__m"[\s\S]*?<\/p>/, "");
    };
    const inMedia = before();
    fireEvent.click(tab("Meta"));
    expect(before()).toBe(inMedia);
  });

  it("«Ver» cambia al Meta, deja #meta-peso-ligero en la dirección, va a su tarjeta y le da el foco", async () => {
    render(<RankingModes views={withNotice} />);
    const before = window.history.length;
    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: "Ver el peso ligero en el ranking Meta" }));
    });
    expect(tab("Meta").getAttribute("aria-selected")).toBe("true");
    expect(window.location.hash).toBe("#meta-peso-ligero");
    expect(window.history.length).toBe(before);
    expect(scrolled).toEqual(["peso-ligero"]);
    expect(document.activeElement?.textContent).toBe("Peso Ligero");
    expect(document.cookie).toContain(`${RANKING_MODE_COOKIE}=meta`);
    expect(aviso()).toBeNull();
  });

  it("en el Meta no sale", () => {
    render(<RankingModes views={withNotice} initial="meta" />);
    expect(aviso()).toBeNull();
  });

  it("sin aviso (los mismos nº 1, o sin datos del Meta), nada", () => {
    render(<RankingModes views={views} />);
    expect(aviso()).toBeNull();
  });
});

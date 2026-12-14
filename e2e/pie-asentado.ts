import { expect, type Page } from "@playwright/test";

// [n-26] The footer's main event as a poster (footer-estelar.tsx, .p3e): its
// words come by fetch once the footer is near (/api/live/now, then
// /api/live/estelar). A test that measures the page has to wait for them, or
// it measures the footer sometimes with them and sometimes without.

const esquina = (id: number, nombre: string, bandera: string, pais: string, puesto: string | null) => ({
  id, nombre, apellido: nombre.split(" ").at(-1), pais, bandera, puesto, record: "21-6-0", foto: null, fondo: false,
});

/** A card a month ahead, or on air tonight, with every text the poster can carry. */
export function respuestasDelPie(modo: "semana" | "directo") {
  const directo = modo === "directo";
  const prelims = new Date(Date.now() + (directo ? -2 : 24 * 30) * 3_600_000).toISOString();
  return {
    now: {
      phase: directo ? "live" : "none",
      live: directo,
      eventId: 1104,
      eventName: "UFC Fight Night: Rodriguez vs. Garcia",
      daysUntil: directo ? 0 : 30,
      prelimsAt: prelims,
      mainAt: prelims,
      city: "Dallas",
    },
    estelar: {
      estelar: {
        eventId: 1104,
        fightId: 21384,
        division: "Peso Pluma",
        asaltos: 5,
        roja: esquina(7032, "Yair Rodriguez", "mx", "México", "n.º 8"),
        azul: esquina(6310, "Steve Garcia", "us", "Estados Unidos", "n.º 10"),
        casas: { roja: 41, azul: 59 },
      },
    },
  };
}

/**
 * The footer with the same poster every day: what it says depends on the card
 * of the week (odds or not, on air or not), and so do the nodes it has. Call it
 * BEFORE page.goto.
 */
export async function fijarPie(page: Page, modo: "semana" | "directo" = "semana"): Promise<void> {
  const { now, estelar } = respuestasDelPie(modo);
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: now }));
  await page.route("**/api/live/estelar", (route) => route.fulfill({ status: 200, json: estelar }));
}

/**
 * Goes down to the footer and waits until its band has said everything: the
 * headline in place and no reserved space waiting for the poster. With no card
 * ahead, or with the poster's request failed, there is no poster, and that is
 * settled too (footer-show.tsx gives up after 8 s).
 */
export async function esperarPie(page: Page): Promise<void> {
  if ((await page.locator("footer .p3__show").count()) === 0) return; // /offline
  await page.locator("footer.p3").evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
  await expect(page.locator("footer .p3__t"), "el titular del pie no llega").not.toHaveText("");
  await expect(page.locator("footer .p3e--hueco"), "el cartel del pie no termina de llegar").toHaveCount(0);
}

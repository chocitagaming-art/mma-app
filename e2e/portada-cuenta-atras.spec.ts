import { Pool } from "pg";
import { expect, test } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// cuenta-atras (s22, tanda 5, final/v2/portada.html §1): the home hero's
// «Próxima velada» counts to the FIRST segment of the next card (early prelims
// → prelims → main) with the REAL time of the database, never a date written
// in the test: the card the hero shows is read from its «Ver la cartelera»
// link and its times from the base (read only, same DATABASE_URL as the
// server). In Spain's zone, as the owner reads it. Without a next event the
// hero draws no countdown: src/components/home/home-hero.test.ts (fixed data).

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-light", "un proyecto basta: la prueba fija su zona y su reloj");
});

test.use({ timezoneId: "Europe/Madrid", serviceWorkers: "block" });

type Tramos = { early: string | null; prelims: string | null; main: string | null };

async function tramosDe(eventId: number): Promise<Tramos> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: la hora de la velada se lee de la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    const { rows } = await pool.query<Tramos>(
      `SELECT early_prelims_time AS early, prelims_time AS prelims, start_time AS main FROM events WHERE id = $1`,
      [eventId],
    );
    if (!rows[0]) throw new Error(`el evento ${eventId} del hero no está en la base`);
    const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
    return { early: iso(rows[0].early), prelims: iso(rows[0].prelims), main: iso(rows[0].main) };
  } finally {
    await pool.end();
  }
}

test("cuenta-atras: hasta el primer tramo de la próxima velada, con la hora de la base", async ({ page }) => {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.goto("/");
  const hero = page.locator('section:has(h1)').first();
  const cartelera = hero.getByRole("link", { name: /^Ver la cartelera/ });
  test.skip((await cartelera.count()) === 0, "la base no tiene próxima velada: el hero no lleva cuenta atrás");
  const href = await cartelera.first().getAttribute("href");
  const eventId = Number(/^\/eventos\/(\d+)$/.exec(href ?? "")?.[1]);
  expect(eventId, `«${href}» no lleva a un evento`).toBeGreaterThan(0);

  const tramos = await tramosDe(eventId);
  const candidatos: [string, string][] = [];
  if (tramos.early) candidatos.push(["las preliminares tempranas", tramos.early]);
  if (tramos.prelims) candidatos.push(["las preliminares", tramos.prelims]);
  if (tramos.main) candidatos.push(["el estelar", tramos.main]);
  const timer = hero.getByRole("timer");
  if (candidatos.length === 0) {
    await expect(timer, "sin hora real no puede haber cuenta atrás").toHaveCount(0);
    return;
  }
  const [nombre, primero] = candidatos.reduce((a, b) => (b[1] < a[1] ? b : a));
  const inicio = new Date(primero);
  const madrid = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", ...opts }).format(inicio);
  const dia = `${madrid({ weekday: "long" })} ${madrid({ day: "numeric" })} de ${madrid({ month: "long" })}`;
  const hora = madrid({ hour: "2-digit", minute: "2-digit" });

  // A fixed clock 2 d 3 h 4 min 5 s before the first segment.
  await page.clock.setFixedTime(new Date(inicio.getTime() - ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000));
  await page.reload();
  await esperarHidratacion(page);
  await expect(timer).toHaveAttribute("aria-label", `Cuenta atrás hasta ${nombre} del ${dia} a las ${hora}`);
  await expect(timer.locator(".clock__u .num")).toHaveText(["02", "03", "04", "05"]);
});

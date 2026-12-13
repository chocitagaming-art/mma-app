import { expect, test } from "@playwright/test";

// [cartel] (owner, 13-dic-2026, option C): the footer's main event is a poster.
// Codex's review of it: the slant was only painted, so on a phone a tap on the
// red field, right of the middle, opened the blue fighter. The touch area must
// follow the slant, and the two busts must stay apart at every width.

const corner = (id: number, nombre: string) => ({
  id, nombre, apodo: null, bandera: null, pais: "España", puesto: "n.º 1", record: "10-0-0", foto: null, fondo: false,
});

test("the two corners of the footer's poster: each tap opens its own fighter, at every width", async ({ page }) => {
  // The real answer for its shape (an event name, its date…), with known corners.
  await page.route("**/api/live/estelar", async (route) => {
    const real = await (await route.fetch()).json();
    const estelar = { ...real.estelar, roja: { ...real.estelar?.roja, ...corner(1, "Rojo Uno") }, azul: { ...real.estelar?.azul, ...corner(2, "Azul Dos") } };
    await route.fulfill({ json: { ...real, estelar } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const duo = page.locator(".p3e__duo");
  for (let i = 0; i < 15 && (await duo.count()) === 0; i++) {
    await page.evaluate((k) => window.scrollTo(0, document.body.scrollHeight - (k % 2 ? 1500 : 0)), i);
    await page.waitForTimeout(700);
  }
  for (const width of [390, 320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    // the middle of the screen: at the top, the fixed header takes the tap
    await duo.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const hits = await duo.evaluate((el) => {
      const d = el.getBoundingClientRect();
      const pic = el.querySelector(".p3e__pic")!.getBoundingClientRect();
      const mid = d.left + d.width / 2;
      const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("a")?.getAttribute("href") ?? null;
      return {
        redRightOfMiddle: at(mid + 6, pic.top + 30),
        blueLeftOfMiddle: at(mid - 4, pic.bottom - 4),
        red: at(d.left + 20, pic.bottom - 30),
        blue: at(d.right - 20, pic.bottom - 30),
      };
    });
    expect.soft(hits, `at ${width}`).toEqual({
      redRightOfMiddle: "/fighters/1",
      blueLeftOfMiddle: "/fighters/2",
      red: "/fighters/1",
      blue: "/fighters/2",
    });
  }
});

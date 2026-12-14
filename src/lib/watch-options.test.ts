import { describe, expect, it } from "vitest";

import { WATCH_OPTIONS_NOTE, buildWatchOptions } from "@/lib/watch-options";

// «Dónde verlo en España» (S2-F, revisado con i9 el 29-nov-2026). La lista se
// comprobó en las webs oficiales el 14-dic-2026 (ev-14): no se sabe qué canal
// emite CADA velada. Hasta el 29-nov prometía «Todas las veladas de UFC
// en directo» en HBO Max y los «Early prelims en directo» en Fight Pass; ahora
// dice lo que cada plataforma ha ofrecido, en español, y la nota lo avisa.

describe("buildWatchOptions", () => {
  it("devuelve 1 opción gratis + 3 de pago, todas con enlace https", () => {
    const options = buildWatchOptions({ hasEarlyPrelims: true });
    expect(options).toHaveLength(4);
    expect(options.filter((o) => o.kind === "free")).toHaveLength(1);
    expect(options.filter((o) => o.kind === "paid")).toHaveLength(3);
    for (const option of options) {
      expect(option.url).toMatch(/^https:\/\//);
      expect(option.label.length).toBeGreaterThan(0);
      expect(option.detail.length).toBeGreaterThan(0);
    }
  });

  // [ev-14] ufc.com puts them on UFC Fight Pass for Spain; nobody official says
  // they are free on YouTube here, which is what this said until 14-dic-2026.
  it("las preliminares tempranas, en Fight Pass, solo cuando el evento las tiene, y en español; en abierto, nunca", () => {
    const withEarly = buildWatchOptions({ hasEarlyPrelims: true });
    const withoutEarly = buildWatchOptions({ hasEarlyPrelims: false });
    expect(withEarly.filter((o) => /preliminares tempranas/i.test(o.detail)).map((o) => o.label)).toEqual(["UFC Fight Pass"]);
    expect(withoutEarly.filter((o) => /preliminares tempranas/i.test(o.detail))).toEqual([]);
    for (const option of [...withEarly, ...withoutEarly]) {
      expect(option.detail).not.toMatch(/prelims/i);
    }
  });

  it("no promete lo que no sabemos: ni «todas las veladas» ni un directo seguro, y la nota lo dice", () => {
    for (const option of buildWatchOptions({ hasEarlyPrelims: true })) {
      expect(option.detail).not.toMatch(/todas las veladas/i);
      expect(option.detail).not.toMatch(/\ben directo\b/i);
    }
    expect(WATCH_OPTIONS_NOTE).toMatch(/diciembre de 2026/);
    expect(WATCH_OPTIONS_NOTE).toMatch(/compru[eé]ba/i);
    expect(WATCH_OPTIONS_NOTE).not.toMatch(/oficial/i);
  });

  it("incluye las plataformas de España", () => {
    const labels = buildWatchOptions({ hasEarlyPrelims: false }).map((o) => o.label);
    expect(labels).toContain("HBO Max");
    expect(labels).toContain("Eurosport 2");
    expect(labels).toContain("UFC Fight Pass");
    expect(labels).toContain("YouTube de UFC");
  });

  it("[ev-14] no nombra operadores que no se han podido confirmar (Orange)", () => {
    expect(buildWatchOptions({ hasEarlyPrelims: true }).map((o) => o.detail).join(" ")).not.toMatch(/Orange|otros operadores/);
  });
});

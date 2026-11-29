import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// i9 (s22, 29-nov): NADIE PINTA EL CANAL DE EMISIÓN.
//
// `events.broadcast` no viene de ufc.com: el scraper de mma-ingesta lo deduce
// del NOMBRE (numerado → «PPV», el resto → «ESPN+ / Fight Pass",
// upcoming_events.py), y eso no es dónde se ve una velada en España. El 13-nov
// lo enseñaban /eventos (sin la etiqueta «estimada»), /eventos/[id], la portada
// y /en-vivo. El dato se queda en la base y en los tipos (lo leen las consultas),
// pero ningún componente lo pinta: este guard lee el CÓDIGO FUENTE de app/ y
// components/ y es rojo con cualquier `.broadcast` nuevo en un .tsx.

const SRC = new URL("../", import.meta.url);

function tsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(fileURLToPath(new URL(dir, SRC)), { withFileTypes: true })) {
    const child = `${dir}${entry.name}`;
    if (entry.isDirectory()) out.push(...tsx(`${child}/`));
    else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) out.push(child);
  }
  return out;
}

describe("i9 · el canal de emisión inventado", () => {
  it("ningún componente ni página pinta `.broadcast`", () => {
    const culpables = [...tsx("app/"), ...tsx("components/")].filter((ruta) =>
      /\.broadcast\b/.test(readFileSync(fileURLToPath(new URL(ruta, SRC)), "utf8")),
    );
    expect(culpables).toEqual([]);
  });
});

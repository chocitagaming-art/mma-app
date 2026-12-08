import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { sedeEs } from "@/lib/sede";

// [sedes-es] LA SEDE, EN ESPAÑOL Y CON MAYÚSCULAS NORMALES (dueño, Ronda 3, 7-dic-2026).
//
// La ficha del evento 1105 decía «THE VENUE, RIYADH, SAUDI ARABIA» y /ufc-hoy
// «The Venue, Riyadh, Saudi Arabia». El formato es el de las maquetas
// (final/evento-pasado.html: «The Venue, Riad (Arabia Saudí)», «ABHA Arena,
// Doha (Catar)») y el del lugar de nacimiento de la ficha (birthPlaceEs): el
// país entre paréntesis, con el mismo nombre que da countryNameEs (t-paises).
//
// ⚠️ ESTE FICHERO SE PONE ROJO CON EL CÓDIGO ANTERIOR: sedeEs no existía y las
// pantallas pintaban `location` tal cual.

describe("[sedes-es] sedeEs · las sedes reales de la base", () => {
  it.each([
    ["The Venue, Riyadh, Saudi Arabia", "The Venue, Riad (Arabia Saudí)"],
    ["Riyadh, Riyadh, Saudi Arabia", "Riad (Arabia Saudí)"],
    ["Las Vegas, Nevada, USA", "Las Vegas, Nevada (Estados Unidos)"],
    ["Meta APEX, Las Vegas, NV, United States", "Meta APEX, Las Vegas, Nevada (Estados Unidos)"],
    ["Abu Dhabi, Abu Dhabi, United Arab Emirates", "Abu Dabi (Emiratos Árabes Unidos)"],
    ["Etihad Arena, Abu Dhabi, United Arab Emirates", "Etihad Arena, Abu Dabi (Emiratos Árabes Unidos)"],
    ["ABHA Arena, Doha, Qatar", "ABHA Arena, Doha (Catar)"],
    ["Doha, Qatar", "Doha (Catar)"],
    ["Accor Arena, Paris, France", "Accor Arena, París (Francia)"],
    ["Paris, Ile-de-France, France", "París, Isla de Francia (Francia)"],
    ["London, England, United Kingdom", "Londres, Inglaterra (Reino Unido)"],
    ["Manchester, England, United Kingdom", "Manchester, Inglaterra (Reino Unido)"],
    ["Mexico City, Distrito Federal, Mexico", "Ciudad de México, Distrito Federal (México)"],
    ["Sydney, New South Wales, Australia", "Sídney, Nueva Gales del Sur (Australia)"],
    ["Perth, Western Australia, Australia", "Perth, Australia Occidental (Australia)"],
    ["Scotiabank Arena, Toronto, ON, Canada", "Scotiabank Arena, Toronto, Ontario (Canadá)"],
    ["Rio de Janeiro, Rio de Janeiro, Brazil", "Río de Janeiro (Brasil)"],
    ["Sao Paulo, Sao Paulo, Brazil", "São Paulo (Brasil)"],
    ["Newark, New Jersey, USA", "Newark, Nueva Jersey (Estados Unidos)"],
    ["Nashville, Tennessee, USA", "Nashville, Tennessee (Estados Unidos)"],
    ["Kansas City, Missouri, USA", "Kansas City, Misuri (Estados Unidos)"],
    ["Macau, China", "Macao (China)"],
    ["Shanghai, Hebei, China", "Shanghái, Hebei (China)"],
    ["Baku, Azerbaijan", "Bakú (Azerbaiyán)"],
    ["Madison Square Garden, New York, NY, United States", "Madison Square Garden, Nueva York (Estados Unidos)"],
    ["New York City, New York, USA", "Nueva York (Estados Unidos)"],
    ["Xfinity Mobile Arena, Philadelphia, PA, United States", "Xfinity Mobile Arena, Filadelfia, Pensilvania (Estados Unidos)"],
    ["Singapore, Singapore", "Singapur"],
    ["Montreal, Quebec, Canada", "Montreal, Quebec (Canadá)"],
    ["Moscow, Moscow, Russia", "Moscú (Rusia)"],
  ])("%s → %s", (location, esperado) => {
    expect(sedeEs(location)).toBe(esperado);
  });
});

describe("[sedes-es] sedeEs · lo que no está en la tabla", () => {
  it("🔴 todo en mayúsculas sale con mayúsculas normales, y se traduce igual", () => {
    expect(sedeEs("RIYADH, SAUDI ARABIA")).toBe("Riad (Arabia Saudí)");
    expect(sedeEs("LAS VEGAS, NEVADA, USA")).toBe("Las Vegas, Nevada (Estados Unidos)");
    expect(sedeEs("THE VENUE, RIYADH, SAUDI ARABIA")).toBe("The Venue, Riad (Arabia Saudí)");
  });

  it("en mayúsculas, las siglas conocidas se quedan en siglas", () => {
    expect(sedeEs("UFC APEX, LAS VEGAS, NV, USA")).toBe("UFC APEX, Las Vegas, Nevada (Estados Unidos)");
  });

  it("🔴 en mayúsculas, las palabras de enlace van en minúscula y las siglas no se rompen", () => {
    expect(sedeEs("PALACIO DE LOS DEPORTES, MEXICO CITY, MEXICO")).toBe(
      "Palacio de los Deportes, Ciudad de México (México)",
    );
    expect(sedeEs("SAO JOSE DO RIO PRETO, BRAZIL")).toBe("Sao Jose do Rio Preto (Brasil)");
    expect(sedeEs("TBD")).toBe("TBD");
  });

  it("una ciudad desconocida se queda como viene, sin romper", () => {
    expect(sedeEs("Kallang, Singapore")).toBe("Kallang (Singapur)");
    expect(sedeEs("Jaragua do Sul, Santa Catarina, Brazil")).toBe("Jaraguá do Sul, Santa Catarina (Brasil)");
    expect(sedeEs("Springfield, Nowhere")).toBe("Springfield, Nowhere");
    expect(sedeEs("SPRINGFIELD, NOWHERE LAND")).toBe("Springfield, Nowhere Land");
  });

  it("🔴 una abreviatura de estado se lee con su país: «WA» en Australia no es Washington", () => {
    expect(sedeEs("RAC Arena, Perth, WA, Australia")).toBe("RAC Arena, Perth, Australia Occidental (Australia)");
    expect(sedeEs("Climate Pledge Arena, Seattle, WA, USA")).toBe(
      "Climate Pledge Arena, Seattle, Washington (Estados Unidos)",
    );
    expect(sedeEs("Afterpay Arena, Sydney Olympic Park, NSW, Australia")).toBe(
      "Afterpay Arena, Sydney Olympic Park, Nueva Gales del Sur (Australia)",
    );
  });

  it("sin país al final, sin paréntesis", () => {
    expect(sedeEs("T-Mobile Arena, Las Vegas, NV")).toBe("T-Mobile Arena, Las Vegas, Nevada");
  });

  it("vacía → null", () => {
    expect(sedeEs(null)).toBeNull();
    expect(sedeEs(undefined)).toBeNull();
    expect(sedeEs("  ")).toBeNull();
    expect(sedeEs(" , ")).toBeNull();
  });
});

// The wiring: no screen paints `location` as it comes. A `{x.location}`,
// `${x.location}` or `[..., x.location]` in a page or a component is the raw
// English string again, and only on that screen.
const SRC = new URL("./../", import.meta.url);

function recorrer(ruta: string): string[] {
  const salida: string[] = [];
  for (const e of readdirSync(fileURLToPath(new URL(ruta, SRC)), { withFileTypes: true })) {
    const hijo = `${ruta}${e.name}`;
    if (e.isDirectory()) salida.push(...recorrer(`${hijo}/`));
    else if (/\.tsx$/.test(e.name) && !/\.(test|spec)\.tsx$/.test(e.name)) salida.push(hijo);
  }
  return salida;
}

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, SRC)), "utf8");
// An array element (`[a, x.location]`, `[x.location, …]` or one per line), not a
// function argument (`cardShortName(name, fight.location, date)`).
const A_PELO =
  /\$\{\s*\w+\.location\s*\}|\{\s*\w+\.location\s*\}|,\s*\w+\.location\s*\]|\[\s*\w+\.location\b|^\s*\w+\.location,\s*$/m;

describe("[sedes-es] dónde se pinta la sede", () => {
  const pantallas = [...recorrer("app/"), ...recorrer("components/")];

  it("se lee de verdad el árbol de páginas y componentes", () => {
    expect(pantallas.length).toBeGreaterThan(100);
    expect(pantallas).toContain("app/eventos/[id]/page.tsx");
    expect(pantallas).toContain("app/ufc-hoy/page.tsx");
  });

  it("🔴 ninguna pantalla pinta location a pelo", () => {
    expect(pantallas.filter((ruta) => A_PELO.test(leer(ruta)))).toEqual([]);
  });

  it("🔴 la ficha del evento, /ufc-hoy, /eventos, la portada, la búsqueda y el combate usan sedeEs", () => {
    const conSedeEs = pantallas.filter((ruta) => /\bsedeEs\(/.test(leer(ruta))).sort();
    expect(conSedeEs).toEqual(
      [
        "app/eventos/[id]/page.tsx",
        "app/ufc-hoy/page.tsx",
        "components/event-search-combobox.tsx",
        "components/eventos/event-row.tsx",
        "components/eventos/week-card.tsx",
        "components/fight/fight-face-off.tsx",
        "components/home/last-event-section.tsx",
        // [d-20] «La sala» de /en-vivo: la sede de la velada, en la cabecera de «Semana de la velada»
        "components/live/live-idle.tsx",
        "components/search-hero.tsx",
      ].sort(),
    );
  });
});

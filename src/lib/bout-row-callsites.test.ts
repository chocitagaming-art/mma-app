import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { ROW_LAYOUTS } from "@/components/event-bout-row-layout";

// QUIÉN PINTA LA FILA DE CARTELERA, Y CON QUÉ CARAS.
//
// <EventBoutRow> tiene dos tamaños de cara (headshotSize, ver ROW_LAYOUTS en
// components/event-bout-row-layout.ts): la fila grande (72/96 px, con el
// original de ufc.com, en la placa del color de su esquina) y la pequeña (36/48,
// en placa gris: el dueño, 14-dic, n-27). Qué sitio pide cuál lo decidió
// el dueño, y no se deduce de nada: el 29-oct-2026 la portada («ponemos las
// fotos de las cabezas más grandes y nítidas») y el 30-oct la cartelera de
// /eventos/[id] y /ufc-hoy, y esa misma noche /en-vivo (el «Ver en directo» de
// la ficha llevaba a caras pequeñas). Las «Peleas canceladas» de la ficha se
// quedan pequeñas: son combates que no se van a celebrar.
//
// Ningún test de geometría ve un sitio que se queda con la fila de siempre: la
// pequeña también cabe. Por eso el guard va sobre el CÓDIGO FUENTE, como
// live-embed-callsites.test.ts: cada <EventBoutRow de app/ y components/, con lo
// que recorre (`section.bouts`, `event.cancelledBouts`…) y lo que pide. Un sitio
// nuevo, uno que desaparece o uno que cambia de tamaño es ROJO, y quien lo toque
// tiene que decidirlo a conciencia aquí.
//
// Este fichero vive en lib/ y no se lee a sí mismo (ver live-embed-callsites).

const SRC = new URL("../", import.meta.url);

function leerFuente(ruta: string): string {
  return readFileSync(fileURLToPath(new URL(ruta, SRC)), "utf8");
}

function recorrerTsx(rutaRelativa: string): string[] {
  const encontrados: string[] = [];
  for (const entrada of readdirSync(fileURLToPath(new URL(rutaRelativa, SRC)), {
    withFileTypes: true,
  })) {
    const hijo = `${rutaRelativa}${entrada.name}`;
    if (entrada.isDirectory()) {
      encontrados.push(...recorrerTsx(`${hijo}/`));
    } else if (entrada.name.endsWith(".tsx")) {
      encontrados.push(hijo);
    }
  }
  return encontrados;
}

type Sitio = { clave: string; tamano: string };

// Cada etiqueta <EventBoutRow …/> del fichero, con la lista que recorre (el
// `.map(` más cercano por encima) y su headshotSize: "large", "default" si no
// lo pide, o el texto tal cual si es otra cosa (una variable también es rojo:
// el tamaño tiene que leerse en el sitio).
function sitiosDe(ruta: string): Sitio[] {
  const src = leerFuente(ruta);
  const sitios: Sitio[] = [];
  for (const { index } of src.matchAll(/<EventBoutRow\b/g)) {
    const fin = src.indexOf("/>", index);
    if (fin === -1) throw new Error(`${ruta}: <EventBoutRow sin cerrar`);
    const etiqueta = src.slice(index, fin + 2);
    const antes = src.slice(0, index);
    const mapas = [...antes.matchAll(/([\w.?]+)\.map\(/g)];
    const lista = mapas.at(-1)?.[1] ?? "(sin .map)";
    const pedido = /\bheadshotSize=(?:"([^"]*)"|\{([^}]*)\})/.exec(etiqueta);
    const tamano = pedido ? (pedido[1] ?? `{${pedido[2]}}`) : "default";
    sitios.push({ clave: `${ruta} · ${lista}`, tamano });
  }
  return sitios;
}

// El mapa decidido. Clave: fichero · lo que recorre.
const MAPA: Record<string, "large" | "default"> = {
  // La portada ya no la pinta (d-2, 1-dic-2026): «Resultados» usa la fila de la
  // ficha del evento pasado (EventCardRow), como final/v2/portada.html §3.
  // La cartelera de la ficha del evento (30-oct) SOLO mientras la velada está
  // en directo (s22, tanda 4, «evento-en-directo-intacto»): fuera del directo
  // la ficha pinta su variante propia, EventCardRow (components/evento/).
  "app/eventos/[id]/page.tsx · section.bouts": "large",
  // Las canceladas de la ficha: plegadas, PEQUEÑAS y en gris a propósito.
  "app/eventos/[id]/page.tsx · event.cancelledBouts": "default",
  // /ufc-hoy, la cartelera de la velada (30-oct), SOLO mientras la velada está
  // en directo (s22, tanda 4): fuera del directo pinta EventCardRow, como la ficha.
  "app/ufc-hoy/page.tsx · seccion.bouts": "large",
  // /en-vivo ya no la pinta (tanda 6b, B12, 2-dic-2026): su cartelera es la
  // fila propia del directo, LiveBoutRow (columna de estado de 150 px y caras de
  // 40/36 px, D6). Lo vigila el describe de abajo.
};

describe("sitios que pintan EventBoutRow", () => {
  const sitios = [...recorrerTsx("app/"), ...recorrerTsx("components/")].flatMap(sitiosDe);

  it("son exactamente los del mapa, ni uno más ni uno menos", () => {
    expect(sitios.map((s) => s.clave).sort()).toEqual(Object.keys(MAPA).sort());
  });

  for (const [clave, tamano] of Object.entries(MAPA)) {
    it(`🔴 ${clave} → ${tamano === "large" ? "la fila grande" : "la pequeña"}`, () => {
      const sitio = sitios.find((s) => s.clave === clave);
      expect(sitio, `${clave} ya no pinta <EventBoutRow>`).toBeDefined();
      expect(sitio?.tamano, `${clave}: headshotSize`).toBe(tamano);
    });
  }
});

// /en-vivo pinta su cartelera con <LiveBoutRow> (tanda 6b, B12), la fila del
// directo de final/v2/directo.html: si vuelve la de siempre, ROJO aquí y no un
// sitio nuevo en el mapa de arriba que pase desapercibido.
// n-27: el rojo y el azul son la esquina; en una pelea que no se celebra no hay
// esquinas, y el gris lo dice (el dueño, 14-dic: «placa inclinada pequeña y en
// gris»).
describe("la placa de cada fila", () => {
  it("🔴 la grande, del color de su esquina; la pequeña, gris", () => {
    expect(ROW_LAYOUTS.large.cornerColour).toBe(true);
    expect(ROW_LAYOUTS.default.cornerColour).toBe(false);
  });
});

describe("/en-vivo pinta LiveBoutRow", () => {
  it("🔴 app/en-vivo pinta <LiveBoutRow y ningún <EventBoutRow", () => {
    const rutas = recorrerTsx("app/en-vivo/");
    const fuentes = rutas.map((ruta) => [ruta, leerFuente(ruta)] as const);
    const conFila = fuentes.filter(([, src]) => /<LiveBoutRow\b/.test(src)).map(([ruta]) => ruta);
    expect(conFila, "/en-vivo ya no pinta su cartelera con LiveBoutRow").toEqual(["app/en-vivo/page.tsx"]);
    const conVieja = fuentes.filter(([, src]) => /<EventBoutRow\b/.test(src)).map(([ruta]) => ruta);
    expect(conVieja, "/en-vivo vuelve a pintar la fila de siempre").toEqual([]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildEventVideos } from "@/lib/event-videos";

// 🪤 EL RÓTULO NO SE INVENTA, Y ESO HAY QUE CABLEARLO EN CADA SITIO.
//
// El 18-sep-2026 el matcher de careos casó para el UFC 331 (id 1090) un short de
// 17 s titulado «what are these faceoffs saying?! #ufc331». La ficha del evento y
// /en-vivo lo pintaron bajo un rótulo escrito a mano —«Careo oficial»— y ninguna
// de las dos dijo nunca cómo se llamaba el vídeo, así que el error solo se veía
// dándole al play. Con el título real a la vista, un vídeo equivocado se delata
// solo. Es la misma lección que ya dejó escrita `event-live-embed.tsx`.
//
// Este fichero corre en environment "node", sin DOM (vitest.config.ts: el DOM
// existe desde el 11-dic, pero solo en los *.dom.test.tsx que lo piden con su
// comentario de entorno —no se copia aquí: vitest lo lee en cualquier comentario
// y cambiaría el entorno de este fichero—; este guard no monta nada), así que va
// sobre el CÓDIGO FUENTE,
// igual que hacen `live-embed-callsites.test.ts` y `contrast.test.ts`.
//
// Honestidad sobre lo que esto vale: comprueba que el título REAL está cableado
// en los dos sitios y que el vídeo del pesaje llega a la sección, no que se
// pinten bonitos. El mapeo de las columnas lo cubre `queries/event-videos.sql.test.ts`.

const SRC = new URL("../", import.meta.url);

function leerFuente(ruta: string): string {
  return readFileSync(fileURLToPath(new URL(ruta, SRC)), "utf8");
}

// Recorrido manual en vez de `readdirSync(..., { recursive: true })` para que se
// vea qué se mira y qué no: solo `app/` y `components/`. Este fichero vive en
// `lib/` y por eso no se lee a sí mismo — un vigilante que se cuenta entre los
// vigilados no vigila nada (misma trampa documentada en contrast.test.ts).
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

// Se recorta la ETIQUETA, no el fichero: así el aserto exige que la prop esté en
// ESTA llamada (y no en cualquier otra línea del fichero que la mencione, un
// comentario incluido) y el fallo no escupe 400 líneas de JSX.
function etiqueta(src: string, componente: string): string | null {
  const inicio = src.indexOf(`<${componente}`);
  if (inicio === -1) {
    return null;
  }
  const fin = src.indexOf("/>", inicio);
  return fin === -1 ? null : src.slice(inicio, fin + 2);
}

const PAGINAS_CON_CAREO = ["app/en-vivo/page.tsx", "app/eventos/[id]/page.tsx"];
// [d-6] (8-dic) The event page no longer paints the face-off, the press conference and the
// weigh-in in three sections: it hands their ids and REAL titles to buildEventVideos, and ONE
// player (components/evento/event-videos.tsx) puts the title of the one that is on in its band.
const FICHA = "app/eventos/[id]/page.tsx";
const REPRODUCTOR = "components/evento/event-videos.tsx";
const BANDA = "components/evento/event-videos-band.tsx";

/** The `buildEventVideos({…})` call of the event page. */
function llamadaVideos(): string {
  const src = leerFuente(FICHA);
  const inicio = src.indexOf("buildEventVideos({");
  expect(inicio, `${FICHA} ya no arma la lista de vídeos de la velada`).toBeGreaterThan(-1);
  return src.slice(inicio, src.indexOf("})", inicio));
}
// [d-20] (8-dic) «La sala» de /en-vivo, sin velada: su «Semana de la velada» enseña la rueda de
// prensa, el careo y el pesaje de la próxima. Es un tercer sitio a propósito, y lleva el título
// real igual que los otros dos: se comprueba abajo, en «la sala…».
const SALA = "components/live/live-idle.tsx";

describe("el título real del vídeo del careo", () => {
  it("/en-vivo se lo pasa al reproductor en vez del rótulo a mano", () => {
    for (const ruta of ["app/en-vivo/page.tsx"]) {
      const src = leerFuente(ruta);
      const marca = etiqueta(src, "FightVideoPlayer");
      expect(marca, `${ruta} ya no pinta el careo`).not.toBeNull();
      expect(
        marca,
        `${ruta} rotula el careo sin mirar faceoffVideoTitle: un vídeo equivocado ` +
          "volvería a pasar por «Careo oficial» sin que nada lo desmienta",
      ).toContain("faceoffVideoTitle");
    }
  });

  it("[d-6] la ficha se lo pasa a la lista, y el reproductor único lo pone en el ▶ y en su rótulo", () => {
    expect(llamadaVideos()).toContain("faceoffVideoTitle: event.faceoffVideoTitle");
    const src = leerFuente(REPRODUCTOR);
    // Since Codex's review of 8-dic the player is a ClickToPlay (turn manager).
    const marca = etiqueta(src, "ClickToPlay") ?? "";
    expect(src, `${REPRODUCTOR}: el título del ▶ ya no es el real`).toContain(
      "const title = current.title ?? current.fallbackTitle;",
    );
    expect(marca, `${REPRODUCTOR}: el ▶ no lleva el título real`).toContain("title={title}");
    expect(marca, `${REPRODUCTOR}: el nombre del ▶ no lleva el título real`).toContain(
      "linkLabel={facadePlayName(current.label, title)}",
    );
    expect(src, `${REPRODUCTOR}: el rótulo de retransmisión no lleva el título real`).toContain(
      "<VideoBand brand={current.label} title={current.title}>",
    );
  });

  it("y además lo enseñan en pantalla, no solo en el texto accesible", () => {
    // El texto accesible del reproductor lo lee un lector de pantalla; el que
    // mira la ficha necesita VER de qué vídeo se trata. Son dos usos distintos
    // del mismo dato y el segundo es el que cazó el short del UFC 331. Desde
    // t1/careo-marco (3-dic) se ve en el rótulo de retransmisión, debajo del
    // reproductor: <VideoBand title={…faceoffVideoTitle}>. En la ficha, desde
    // [d-6], lo cubre el test de arriba (un solo reproductor para los tres).
    for (const ruta of ["app/en-vivo/page.tsx"]) {
      const src = leerFuente(ruta);
      const inicio = src.indexOf('<VideoBand brand="Careo oficial"');
      expect(inicio, `${ruta} ya no pone el careo en su rótulo de retransmisión`).toBeGreaterThan(-1);
      const banda = src.slice(inicio, src.indexOf(">", inicio) + 1);
      expect(banda, `${ruta}: el rótulo del careo no lleva el título real`).toContain(
        "title={event.faceoffVideoTitle}",
      );
    }
  });

  it("no hay un tercer sitio que pinte el careo", () => {
    const sitios = [...recorrerTsx("app/"), ...recorrerTsx("components/")]
      .filter((ruta) => leerFuente(ruta).includes("faceoffVideoId"))
      .sort();
    expect(sitios).toEqual([...PAGINAS_CON_CAREO, SALA].sort());
  });
});

describe("el vídeo del pesaje", () => {
  it("[d-6] la ficha pasa el vídeo del pesaje y su título a la lista, y los pesos a la banda", () => {
    const llamada = llamadaVideos();
    expect(llamada).toContain("weighinVideoId: event.weighinVideoId");
    expect(llamada, "el vídeo del pesaje va sin su título").toContain("weighinVideoTitle: event.weighinVideoTitle");
    const banda = etiqueta(leerFuente(FICHA), "EventVideosBand") ?? "";
    expect(banda, "la ficha ya no pinta la tabla del pesaje").toContain("weighIns={weighIns}");
  });

  it("/en-vivo se lo pasa a la sección de pesaje", () => {
    for (const ruta of ["app/en-vivo/page.tsx"]) {
      const marca = etiqueta(leerFuente(ruta), "EventWeighInsSection");
      expect(marca, `${ruta} ya no pinta el pesaje`).not.toBeNull();
      expect(marca, `${ruta} pinta el pesaje sin el vídeo`).toContain(
        "weighinVideoId",
      );
      expect(marca, `${ruta} pasa el vídeo del pesaje sin su título`).toContain(
        "weighinVideoTitle",
      );
    }
  });

  it("no hay un tercer sitio que pinte el pesaje", () => {
    const sitios = [...recorrerTsx("app/"), ...recorrerTsx("components/")]
      .filter((ruta) => leerFuente(ruta).includes("<EventWeighInsSection"))
      .sort();
    expect(sitios).toEqual(["app/en-vivo/page.tsx", SALA].sort());
    // [d-6] la tabla sin vídeo, a dos columnas: solo en la banda de la ficha
    const bloque = [...recorrerTsx("app/"), ...recorrerTsx("components/")].filter((ruta) =>
      leerFuente(ruta).includes("<EventWeighInsBlock"),
    );
    expect(bloque).toEqual([BANDA]);
  });

  it("la sección no afirma que la señal sea de la UFC", () => {
    // El pesaje del UFC 331 lo sube TheMacLife, un canal de terceros. Un rótulo
    // como el del directo («canal oficial de la UFC») sería falso aquí, y es
    // exactamente el tipo de frase que se cuela al copiar un componente.
    const src = leerFuente("components/event-weigh-ins.tsx");
    expect(src).not.toContain("canal oficial");
    expect(src, "el título real del vídeo dejó de pintarse").toContain("videoTitle");
  });
});

// LA RUEDA DE PRENSA (migración 033 de mma-ingesta). Desde [d-6] (8-dic) va en el
// reproductor único de la ficha: lo que se pinta lo juzgan lib/event-videos.test.ts y
// components/evento/event-videos.test.ts; aquí, que la ficha lo cablee y que no se cuele
// en ningún otro sitio.
describe("el vídeo de la rueda de prensa", () => {
  const BASE = {
    eventName: "UFC 333",
    eventDate: "2026-10-31",
    upcoming: false,
    countdownVideoId: null,
    countdownVideoTitle: null,
    faceoffVideoId: "careo",
    faceoffVideoTitle: null,
    pressVideoId: "rueda",
    pressVideoTitle: null,
    weighinVideoId: "pesaje",
    weighinVideoTitle: null,
    today: "2026-11-01",
    hasWeighIns: true,
  };

  it("la ficha le pasa el vídeo y su título real a la lista", () => {
    const llamada = llamadaVideos();
    expect(llamada).toContain("pressVideoId: event.pressVideoId");
    expect(llamada, "sin su título, el reproductor rotularía un vídeo que no sabe nombrar").toContain(
      "pressVideoTitle: event.pressVideoTitle",
    );
  });

  it("y no repite un vídeo que la ficha ya enseña como careo o como pesaje", () => {
    const tipos = (input: typeof BASE) => buildEventVideos(input).sources.map((s) => s.kind);
    expect(tipos({ ...BASE, pressVideoId: "careo" })).toEqual(["careo", "pesaje"]);
    expect(tipos({ ...BASE, pressVideoId: "pesaje" })).toEqual(["careo", "pesaje"]);
  });

  it("el directo detectado tampoco repite la rueda de prensa", () => {
    // resolveEventVideo descarta el vídeo que UFC TV detecta si la ficha ya lo
    // enseña más abajo: la rueda de prensa entra en esa lista.
    const src = leerFuente(FICHA);
    const inicio = src.indexOf("resolveEventVideo(");
    expect(inicio, `${FICHA} ya no resuelve el directo`).toBeGreaterThan(-1);
    const llamada = src.slice(inicio, src.indexOf(");", inicio));
    expect(llamada).toContain("event.pressVideoId");
  });

  it("va en la lista justo después del careo y antes del pesaje (orden de publicación)", () => {
    expect(buildEventVideos(BASE).sources.map((s) => s.kind)).toEqual(["careo", "prensa", "pesaje"]);
  });

  it("nada afirma que el vídeo sea de la UFC", () => {
    // La rueda del UFC 333 que eligió el dueño es una resubida del canal «MMA
    // Español», no la conferencia de la UFC (esa es DHLdj5yFWmw, en inglés).
    // Mismo aviso que el pesaje de TheMacLife: un «oficial» aquí sería falso.
    for (const ruta of [REPRODUCTOR, BANDA, "lib/event-videos.ts"]) {
      const src = leerFuente(ruta);
      expect(src, ruta).not.toContain("canal oficial");
      expect(src, ruta).not.toMatch(/Rueda de prensa oficial/i);
    }
  });

  it("solo la pintan la ficha del evento y la sala de /en-vivo sin velada (d-20); la portada no", () => {
    const sitios = [...recorrerTsx("app/"), ...recorrerTsx("components/")]
      .filter((ruta) => leerFuente(ruta).includes("pressVideo"))
      .sort();
    expect(sitios).toEqual([FICHA, SALA].sort());
  });
});

// [countdown] (11-dic-2026) El episodio «Countdown» (migración 038): la ficha lo
// cablea con su título real y el directo detectado no lo repite.
describe("el vídeo del countdown", () => {
  it("la ficha le pasa el vídeo y su título real a la lista", () => {
    const llamada = llamadaVideos();
    expect(llamada).toContain("countdownVideoId: event.countdownVideoId");
    expect(llamada, "sin su título, el reproductor rotularía un vídeo que no sabe nombrar").toContain(
      "countdownVideoTitle: event.countdownVideoTitle",
    );
  });

  it("el directo detectado tampoco repite el countdown", () => {
    const src = leerFuente(FICHA);
    const inicio = src.indexOf("resolveEventVideo(");
    const llamada = src.slice(inicio, src.indexOf(");", inicio));
    expect(llamada).toContain("event.countdownVideoId");
  });

  it("nada lo pinta fuera de la ficha (la sala de /en-vivo no lo usa)", () => {
    const sitios = [...recorrerTsx("app/"), ...recorrerTsx("components/")]
      .filter((ruta) => leerFuente(ruta).includes("countdownVideo"))
      .sort();
    expect(sitios).toEqual([FICHA]);
  });
});

// [d-20] La sala cablea el título REAL de los tres vídeos, no un rótulo a mano.
describe("la sala de /en-vivo sin velada (d-20)", () => {
  it("la rueda de prensa y el careo van con su título real, y el pesaje con su vídeo y su título", () => {
    const src = leerFuente(SALA);
    expect(src).toContain("title={event.pressVideoTitle}");
    expect(src).toContain("title={event.faceoffVideoTitle}");
    const marca = etiqueta(src, "EventWeighInsSection") ?? "";
    expect(marca).toContain("videoId={event.weighinVideoId}");
    expect(marca).toContain("videoTitle={event.weighinVideoTitle}");
  });

  it("y no repite el mismo vídeo dos veces (rueda = careo o pesaje → se calla la rueda)", () => {
    const src = leerFuente(SALA);
    expect(src).toMatch(/event\.pressVideoId !== event\.faceoffVideoId && event\.pressVideoId !== event\.weighinVideoId/);
    expect(src).toMatch(/event\.faceoffVideoId !== event\.weighinVideoId/);
  });
});

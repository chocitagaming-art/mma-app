import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  blend,
  contrastRatio,
  extractBlock,
  oklchToHex,
  parseColorTokens,
  parseHex,
  relativeLuminance,
} from "@/lib/contrast";
import { controlLaneOffset } from "@/lib/fight-timeline-markers";
import { promotionBadge } from "@/lib/promotion-badge";

// Este test LEE globals.css. No es una copia de los valores: si alguien cambia
// un color en el CSS, aquí se entera. Es el único vigilante de contraste que
// tiene el repo, y existe porque la especificación de la película admite por
// escrito que "los ratios citados no se recalcularon".
const CSS = readFileSync(
  fileURLToPath(new URL("../app/globals.css", import.meta.url)),
  "utf8",
);

const claro = parseColorTokens(extractBlock(CSS, ":root") ?? "");
const oscuro = parseColorTokens(extractBlock(CSS, ".dark") ?? "");

// El umbral de WCAG 2.1 SC 1.4.11 para elementos gráficos que transmiten
// información. No es 4.5 (eso es texto, 1.4.3) ni 3.0 por gusto: es la norma.
const UMBRAL = 3;

// La superficie REAL sobre la que se dibuja el bloque de agarre.
//
// NO es --card. Los tiles de la ficha usan PREMIUM_TILE, que es
// `bg-gradient-to-b from-card to-muted/60` (y `dark:to-muted/30`). El extremo
// del degradado lleva alpha, así que compone contra lo que hay DETRÁS del tile,
// que es --background. Medir contra --card a secas regala contraste.
function superficies(tokens: Record<string, string>, alphaMuted: number) {
  const arriba = tokens["--card"];
  const abajo = blend(tokens["--muted"], tokens["--background"], alphaMuted);
  expect(abajo).not.toBeNull();
  return { arriba, abajo: abajo as string };
}

const TEMAS = [
  { nombre: "claro", tokens: claro, alphaMuted: 0.6 },
  { nombre: "oscuro", tokens: oscuro, alphaMuted: 0.3 },
] as const;

// h-8 (3-dic-2026): en la ficha de combate el agarre ya NO va en un tile: va
// sobre el fondo liso de la banda (`.band` de retransmision.css, que pinta
// `background: var(--bg)`). Claro: --bg de `:root:not(.dark)`. Oscuro: --bg
// apunta a --air-bg, el negro de plató de `:root`. Se leen del CSS, no se copian.
const RETRANSMISION = readFileSync(
  fileURLToPath(new URL("../app/retransmision.css", import.meta.url)),
  "utf8",
);
const FONDO_BANDA = {
  claro: parseColorTokens(extractBlock(RETRANSMISION, ":root:not(.dark)") ?? "")["--bg"],
  oscuro: parseColorTokens(extractBlock(RETRANSMISION, ":root") ?? "")["--air-bg"],
} as const;

describe("aritmética de contraste", () => {
  it("parsea hex de 6 y de 3 cifras, y rechaza lo que no lo es", () => {
    expect(parseHex("#d20a0a")).toEqual([210, 10, 10]);
    expect(parseHex("d20a0a")).toEqual([210, 10, 10]);
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(parseHex("oklch(0.5 0.1 30)")).toBeNull();
    expect(parseHex("")).toBeNull();
  });

  it("da los dos extremos que fija la norma", () => {
    // Blanco sobre negro es el máximo posible, y sale 21 exacto.
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    // Un color contra sí mismo es 1: no hay contraste.
    expect(contrastRatio("#d20a0a", "#d20a0a")).toBeCloseTo(1, 5);
  });

  it("es simétrico: el orden de los colores no cambia el número", () => {
    const ida = contrastRatio("#52525b", "#ffffff");
    const vuelta = contrastRatio("#ffffff", "#52525b");
    expect(ida).toBeCloseTo(vuelta as number, 10);
  });

  it("devuelve null en vez de NaN cuando el color no se entiende", () => {
    expect(contrastRatio("#ffffff", "var(--card)")).toBeNull();
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 10);
  });

  it("compone alpha: opaco devuelve el color, transparente el fondo", () => {
    expect(blend("#000000", "#ffffff", 1)).toBe("#000000");
    expect(blend("#000000", "#ffffff", 0)).toBe("#ffffff");
    expect(blend("#ffffff", "#000000", 0.5)).toBe("#808080");
    expect(blend("#ffffff", "#000000", Number.NaN)).toBeNull();
  });

  it("pasa oklch() a hex sRGB, que es como Tailwind v4 declara su paleta", () => {
    // Los extremos: el blanco y el negro no dependen del tono.
    expect(oklchToHex("oklch(100% 0 0)")).toBe("#ffffff");
    expect(oklchToHex("oklch(0% 0 0)")).toBe("#000000");
    // red-500 de Tailwind v4, cuyo hex publicado es #fb2c36. La L acepta las
    // dos formas del CSS: porcentaje y fracción.
    expect(oklchToHex("oklch(63.7% 0.237 25.331)")).toBe("#fb2c36");
    expect(oklchToHex("oklch(0.637 0.237 25.331)")).toBe("#fb2c36");
    // violet-500, que se sale del gamut sRGB: se recorta canal a canal.
    expect(oklchToHex("oklch(60.6% 0.25 292.717)")).toBe("#8e51ff");
    expect(oklchToHex("#8e51ff")).toBeNull();
    expect(oklchToHex("oklch(nada)")).toBeNull();
  });

  it("lee los tokens de cada tema por separado, sin mezclarlos", () => {
    // Mismo nombre, valor distinto en cada bloque: si extractBlock contara mal
    // las llaves, los dos temas devolverían lo mismo.
    expect(claro["--card"]).toBe("#ffffff");
    expect(oscuro["--card"]).toBe("#161619");
    expect(claro["--card"]).not.toBe(oscuro["--card"]);
    expect(extractBlock(CSS, ".selector-que-no-existe")).toBeNull();
  });
});

describe("T7 · el tramo «nadie sujetaba» cumple WCAG 1.4.11", () => {
  it("el token existe declarado en los DOS temas", () => {
    // Un token declarado solo en :root heredaría el valor claro en oscuro, y
    // eso ya pasa a propósito con --brand-ink: el olvido y la decisión se
    // parecen demasiado como para no fijarlo.
    expect(claro["--grip-nobody"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(oscuro["--grip-nobody"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(claro["--grip-nobody"]).not.toBe(oscuro["--grip-nobody"]);
  });

  it("está registrado en @theme inline, sin lo cual no existe la utilidad", () => {
    // Comprobado compilando con el postcss del repo: un token declarado solo en
    // :root/.dark no genera NINGUNA clase de Tailwind. Falla en silencio.
    expect(CSS).toContain("--color-grip-nobody: var(--grip-nobody);");
  });

  it("el fondo de la banda se lee del CSS en los dos temas", () => {
    expect(FONDO_BANDA.claro).toMatch(/^#[0-9a-f]{6}$/i);
    expect(FONDO_BANDA.oscuro).toMatch(/^#[0-9a-f]{6}$/i);
    expect(RETRANSMISION).toMatch(/\.band\{[^}]*background:var\(--bg\)/);
  });

  it("el separador de la barra es el fondo de la banda, no --card", () => {
    // Con --card (blanco) sobre --bg (gris) en claro, el hueco entre tramos se
    // veía como una raya blanca: ya no era «el fondo que asoma».
    const grip = readFileSync(
      fileURLToPath(new URL("../components/fight/fight-grip.tsx", import.meta.url)),
      "utf8",
    );
    expect(grip).toContain('<span className="w-0.5 shrink-0 bg-[var(--bg)]" />');
    expect(grip).not.toMatch(/shrink-0 bg-card/);
  });

  for (const { nombre, tokens } of TEMAS) {
    describe(`tema ${nombre}`, () => {
      const banda = FONDO_BANDA[nombre];
      const fondos = [["sobre la banda", banda]] as const;

      // Los TRES tramos de la barra tienen que despegarse del fondo, no solo el
      // nuevo: si el rojo o el azul dejaran de cumplir, la barra sería igual de
      // inconforme aunque «nadie» estuviera perfecto.
      const tramos = [
        ["--grip-nobody", tokens["--grip-nobody"]],
        ["--corner-red", tokens["--corner-red"]],
        ["--corner-blue", tokens["--corner-blue"]],
      ] as const;

      for (const [tramo, color] of tramos) {
        for (const [donde, fondo] of fondos) {
          it(`${tramo} llega a 3:1 ${donde}`, () => {
            const ratio = contrastRatio(color, fondo);
            expect(ratio).not.toBeNull();
            expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL);
          });
        }
      }

      // --border era el candidato obvio para el tramo «nadie» y es el motivo de
      // que T7 exista. Este test lo deja fijado: mientras siga por debajo de
      // 3:1, volver a él es una regresión, no una simplificación.
      it("--border NO vale para un tramo que significa", () => {
        const ratio = contrastRatio(tokens["--border"], banda);
        expect(ratio).not.toBeNull();
        expect(ratio as number).toBeLessThan(UMBRAL);
      });

      // 1.4.11 no pide solo contraste contra el fondo: lo pide contra los
      // colores ADYACENTES. Y aquí ningún relleno lo cumple contra su vecino:
      // medido, «nadie» contra el rojo da 1.39 y contra el azul 1.26.
      //
      // Por eso los tramos van SEPARADOS por una línea del color de la
      // superficie, y esa línea NO es decorativa: es lo que hace conforme a la
      // barra. Este test existe para que quitarla salga en rojo.
      it("los rellenos NO se distinguen entre sí: el separador es obligatorio", () => {
        const nobodyVsRed = contrastRatio(
          tokens["--grip-nobody"],
          tokens["--corner-red"],
        );
        const nobodyVsBlue = contrastRatio(
          tokens["--grip-nobody"],
          tokens["--corner-blue"],
        );

        expect(nobodyVsRed as number).toBeLessThan(UMBRAL);
        expect(nobodyVsBlue as number).toBeLessThan(UMBRAL);
      });

      it("el separador sí se distingue de los tres tramos que separa", () => {
        // El separador es el color de la banda (--bg), que es lo que se ve por
        // el hueco entre tramo y tramo.
        for (const [, color] of tramos) {
          const ratio = contrastRatio(banda, color);
          expect(ratio).not.toBeNull();
          expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL);
        }
      });
    });
  }
});

// ---------------------------------------------------------------------------
// La banda de agarre de la película (fight-timeline.tsx)
// ---------------------------------------------------------------------------
//
// La banda se dibuja en DOS capas y este fichero fija por qué no puede ser una:
//
//   · el BAÑO, dentro del área de dibujo, tiñe el fondo con el color de quien
//     sujetaba a --timeline-band de opacidad. Es atmósfera: conecta "la línea
//     está plana" con "porque lo tenía en el suelo".
//   · el CARRIL, bajo el eje, a color SÓLIDO y en dos alturas (rojo arriba,
//     azul abajo). Es la capa que afirma.
//
// El reparto no es un gusto: el rojo y el azul de marca tienen casi la misma
// LUMINANCIA, así que como baño se distinguen entre sí ~1,04:1 y ni sólidos
// pasan de 1,11. Un baño rojo/azul a secas no puede decir QUIÉN sujetaba —en
// escala de grises son la misma mancha— y eso incumple 1.4.1. Por eso el dueño
// va codificado por POSICIÓN, igual que las esquinas ya van por FORMA.
describe("la banda de agarre: el baño susurra y el carril afirma", () => {
  // El token es de OPACIDAD, no de color, así que parseColorTokens (que solo
  // entiende hex) no lo ve: se lee a mano.
  function bandAlpha(bloque: string): number {
    const match = /--timeline-band:\s*([\d.]+)\s*;/.exec(bloque);
    expect(match, "falta el token --timeline-band").not.toBeNull();
    return Number(match![1]);
  }

  const ALPHA = {
    claro: bandAlpha(extractBlock(CSS, ":root") ?? ""),
    oscuro: bandAlpha(extractBlock(CSS, ".dark") ?? ""),
  };

  it("el token existe en los DOS temas, y el oscuro necesita más", () => {
    expect(ALPHA.claro).toBeGreaterThan(0);
    expect(ALPHA.oscuro).toBeGreaterThanOrEqual(ALPHA.claro);
  });

  it("NO va registrado en @theme inline, y eso es correcto", () => {
    // Al revés que --grip-nobody, este token no genera ninguna utilidad de
    // Tailwind: se consume con style={{ fillOpacity: "var(--timeline-band)" }}.
    // Registrarlo como --color-* lo convertiría en un color que no es.
    expect(CSS).not.toContain("--color-timeline-band");
  });

  for (const { nombre, tokens, alphaMuted } of TEMAS) {
    describe(`tema ${nombre}`, () => {
      const alpha = ALPHA[nombre];
      const { arriba, abajo } = superficies(tokens, alphaMuted);
      const fondos = [
        ["arriba del degradado", arriba],
        ["abajo del degradado", abajo],
      ] as const;
      const esquinas = ["--corner-red", "--corner-blue"] as const;

      // 🪤 EL NÚMERO QUE DE VERDAD LIMITA EL BAÑO no es su propio contraste:
      // es el de la LÍNEA DE GOLPES por encima de él. Medido, con alpha 0,20 la
      // línea roja cae a 3,43 sobre su propio baño en claro y con 0,25 a 3,15:
      // el baño se empieza a comer el dato principal, que es lo único que la
      // película lleva publicando desde que existe.
      for (const esquina of esquinas) {
        for (const [donde, fondo] of fondos) {
          it(`la línea ${esquina} sigue despegando de su baño ${donde}`, () => {
            const bano = blend(tokens[esquina], fondo, alpha) as string;
            const ratio = contrastRatio(tokens[esquina], bano);
            expect(ratio).not.toBeNull();
            expect(
              ratio as number,
              `con --timeline-band ${alpha} la línea se emborrona sobre su propio baño`,
            ).toBeGreaterThanOrEqual(3.5);
          });
        }
      }

      it("y el baño llega a verse, que es la otra mitad del compromiso", () => {
        for (const esquina of esquinas) {
          for (const [donde, fondo] of fondos) {
            const bano = blend(tokens[esquina], fondo, alpha) as string;
            const ratio = contrastRatio(bano, fondo);
            expect(ratio, `${esquina} ${donde}`).not.toBeNull();
            expect(ratio as number).toBeGreaterThanOrEqual(1.15);
          }
        }
      });

      // 🪤 EL ESPEJO DEL TEST DEL SEPARADOR DE GripBar, y existe por lo mismo:
      // para que quitar la segunda altura del carril salga EN ROJO. Si alguien
      // "simplifica" a un solo carril coloreado según el dueño, el gráfico pasa
      // a decir quién sujetaba únicamente con el tono.
      it("rojo y azul NO se distinguen entre sí: el carril necesita DOS alturas", () => {
        const ratio = contrastRatio(tokens["--corner-red"], tokens["--corner-blue"]);
        expect(ratio).not.toBeNull();
        expect(ratio as number).toBeLessThan(UMBRAL);
      });

      // Y como baño, todavía menos: ni de lejos.
      it("y como baño se parecen aún más", () => {
        for (const [donde, fondo] of fondos) {
          const rojo = blend(tokens["--corner-red"], fondo, alpha) as string;
          const azul = blend(tokens["--corner-blue"], fondo, alpha) as string;
          const ratio = contrastRatio(rojo, azul);
          expect(ratio, donde).not.toBeNull();
          expect(ratio as number).toBeLessThan(1.2);
        }
      });
    });
  }

  // 🪤 ESTE ES EL QUE DE VERDAD PROTEGE 1.4.1, y los dos de arriba no. Los dos
  // de arriba comparan --corner-red con --corner-blue: eso es una propiedad de
  // la PALETA, y sale igual se dibujen uno o dos carriles. Comprobado con una
  // mutación: dejando las dos esquinas a la misma altura, la suite entera
  // seguía en verde mientras el gráfico pasaba a decir quién sujetaba solo con
  // el tono. Por eso el reparto de alturas vive en lib y se comprueba aquí.
  it("el carril reparte a las esquinas en DOS alturas distintas", () => {
    const lane = 4;
    const gap = 2;
    expect(controlLaneOffset("red", lane, gap)).toBe(0);
    expect(controlLaneOffset("blue", lane, gap)).toBe(6);
    // Lo que importa no son los números, sino que no coincidan y que el azul
    // caiga POR DEBAJO del rojo sin solaparse con él.
    expect(controlLaneOffset("blue", lane, gap)).toBeGreaterThanOrEqual(
      controlLaneOffset("red", lane, gap) + lane,
    );
    // Y con la geometría de la variante compacta, que es la otra que existe.
    expect(controlLaneOffset("blue", 7, 3)).toBeGreaterThanOrEqual(
      controlLaneOffset("red", 7, 3) + 7,
    );
  });

  it("y el componente USA ese reparto en vez de calcular la altura a mano", () => {
    const timeline = readFileSync(
      fileURLToPath(new URL("../components/fight/fight-timeline.tsx", import.meta.url)),
      "utf8",
    );
    expect(timeline).toContain("controlLaneOffset(owner, layout.lane, gap)");
  });

  it("el carril CONSUME los tokens de esquina, no un color a pelo", () => {
    // Los tests de arriba miden --corner-red/--corner-blue contra el fondo del
    // tile (3:1, ya cubierto por el bloque de T7). Si el componente pintara el
    // carril con otro color, esa medición no significaría nada.
    const timeline = readFileSync(
      fileURLToPath(new URL("../components/fight/fight-timeline.tsx", import.meta.url)),
      "utf8",
    );
    expect(timeline).toContain("var(--corner-red)");
    expect(timeline).toContain("var(--corner-blue)");
    expect(timeline).toContain('fillOpacity: "var(--timeline-band)"');
  });
});

// ---------------------------------------------------------------------------
// El chip «EN VIVO» de la cabecera (live-nav-chip.tsx)
// ---------------------------------------------------------------------------
//
// 🪤 LO CAZÓ EL MEGATEST DEL 15-AGO, Y SOLO PORQUE ERA DÍA DE VELADA. El chip
// se pinta únicamente en fase "live" o "pre" (evento a menos de 24 h), así que
// en un día cualquiera NO EXISTE en el DOM y axe no puede verlo. Llevaba
// publicándose en la cabecera de TODAS las páginas cada fin de semana de
// velada con `text-primary` sobre `bg-primary/10` = 4,36:1 en tema claro,
// donde el texto pequeño pide 4,5.
//
// Y el agujero simétrico, que es la parte que casi se cuela: el HOVER estaba
// PEOR que el reposo —`bg-primary/20` da 3,66 en claro y 4,22 en oscuro— y
// axe tampoco lo audita, porque no simula el puntero encima. Bajar solo el
// reposo habría dejado el de al lado abierto. Por eso el hover ya no cambia el
// fondo: intensifica el BORDE, y así el ratio del texto es el mismo en los dos
// estados y no hay un segundo número que vigilar.
const UMBRAL_TEXTO = 4.5;

describe("el chip «EN VIVO» de la cabecera cumple WCAG 1.4.3", () => {
  // Tiene que coincidir con live-nav-chip.tsx. Si alguien sube el tinte, este
  // número deja de cuadrar con el CSS y el test de abajo cae.
  const ALPHA_FONDO = 0.05;

  for (const { nombre, tokens } of TEMAS) {
    describe(`tema ${nombre}`, () => {
      // El chip vive en el <header>, que es `bg-background/85` sobre la página:
      // el fondo efectivo es --background, no --card.
      const fondo = blend(tokens["--primary"], tokens["--background"], ALPHA_FONDO);

      it("el texto llega a 4,5:1 en reposo", () => {
        const ratio = contrastRatio(tokens["--primary"], fondo as string);
        expect(ratio).not.toBeNull();
        expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
      });

      it("aguanta en reposo aunque alguien suba el tinte al del hover viejo", () => {
        // 🪤 ESTE ASERTO ESTABA AL REVÉS HASTA EL 15-AGO-2026 (sesión 10).
        //
        // Decía: «con el tinte del hover que había antes (0.2) esto TIENE que
        // incumplir», y lo exigía en los dos temas. Era cierto cuando se
        // escribió, y es la clase de aserto que caduca sin avisar: afirma una
        // propiedad de la PALETA, no del componente.
        //
        // Al aclarar --primary de #f5333a a #ff4f56 para cerrar los 183
        // incumplimientos del hover, ese escenario pasó a dar 4,83 en oscuro y
        // el test se cayó pidiendo que fuera peor. Un test no puede exigir que
        // algo siga estando mal.
        //
        // Lo que se mide ahora es lo que importa de verdad: cuánto margen tiene
        // el chip. En OSCURO la paleta nueva aguanta hasta el tinte 0.2; en
        // CLARO no llega (3,66), y por eso el chip no lleva hover de fondo en
        // ningún tema. Quien impide que alguien se lo vuelva a poner es el
        // aserto sobre el className de abajo, que mira el componente y no la
        // aritmética.
        const conTinteFuerte = blend(tokens["--primary"], tokens["--background"], 0.2);
        const ratio = contrastRatio(tokens["--primary"], conTinteFuerte as string);
        expect(ratio).not.toBeNull();
        const margen = nombre === "oscuro" ? UMBRAL_TEXTO : 3.5;
        expect(
          ratio as number,
          `tema ${nombre}: el chip pierde contraste al oscurecer su propio fondo`,
        ).toBeGreaterThanOrEqual(margen);
      });
    });
  }

  it("live-nav-chip.tsx usa el alpha que este test mide, y no cambia el fondo al pasar el ratón", () => {
    // Sin esto el test mediría una aritmética bonita que el componente no usa.
    //
    // 🪤 Se lee SOLO el className, no el fichero entero. La primera versión de
    // este aserto hacía `expect(fichero).not.toContain("hover:bg-primary")` y
    // salía en rojo por el comentario que explica el arreglo, que menciona las
    // clases viejas. Un vigilante que se lee a sí mismo no vigila nada.
    const chip = readFileSync(
      fileURLToPath(new URL("../components/live/live-nav-chip.tsx", import.meta.url)),
      "utf8",
    );
    const clases = chip.match(/className="([^"]+)"/)?.[1];
    expect(clases, "no encontré el className del chip").toBeDefined();
    // Remodelación s22 (28-nov): the chip moved onto the always-dark header and
    // uses the system's plate (.c1__mini + .plate--tally), measured pair by pair
    // in contrast-retransmision.test.ts. The 5 % tint above still describes UFC
    // TV's badge (next test), which keeps this palette.
    expect(clases).toContain("c1__mini");
    // Cualquier utilidad de fondo en hover vuelve a mover el ratio del texto.
    expect(clases).not.toMatch(/hover:bg-/);
  });

  it("el EN DIRECTO de UFC TV y del directo es la etiqueta del rótulo bajo el vídeo: blanco sobre el rojo de relleno, y lo demás se lee", () => {
    // h-7 (2-dic, «Rótulo de retransmisión»): el chip que latía junto a la
    // placa de UFC TV ya no existe. El estado va en la etiqueta del rótulo
    // (components/playback/broadcast-band.css): roja SOLO en un directo de
    // verdad (blanco sobre --tally-fill), gris en lo demás (--air-ink sobre
    // --air-plate-2), y el título y la fuente sobre --air-bg. Texto: 4,5:1.
    const tv = readFileSync(fileURLToPath(new URL("../components/home/ufc-tv.tsx", import.meta.url)), "utf8");
    expect(tv, "UFC TV vuelve a pintar el chip que late").not.toMatch(/live-dot|rounded-full/);
    const banda = readFileSync(
      fileURLToPath(new URL("../components/playback/broadcast-band.css", import.meta.url)),
      "utf8",
    );
    // The body of the rule whose selector is exactly `sel` (outside @container).
    const regla = (sel: string) =>
      [...banda.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === sel)?.[2] ?? "";
    const vivo = regla(".bcast-wrap .bcast--live .bcast__tag");
    expect(vivo).toMatch(/background:\s*var\(--tally-fill\)/);
    expect(vivo).toMatch(/color:\s*#fff\b/);
    const gris = regla(".bcast-wrap .bcast__tag");
    expect(gris).toMatch(/background:\s*var\(--air-plate-2\)/);
    expect(gris).toMatch(/color:\s*var\(--air-ink\)/);
    expect(gris, "la etiqueta sin directo no puede ser roja").not.toMatch(/tally/);

    const retrans = readFileSync(fileURLToPath(new URL("../app/retransmision.css", import.meta.url)), "utf8");
    const token = (name: string) => {
      const hex = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i").exec(retrans)?.[1];
      expect(hex, `no encontré --${name}`).toBeDefined();
      return hex!;
    };
    for (const [texto, fondo] of [
      ["#ffffff", token("tally-fill")],
      [token("air-ink"), token("air-plate-2")],
      [token("air-ink"), token("air-bg")],
      [token("air-ink-3"), token("air-bg")],
    ]) {
      expect(contrastRatio(texto, fondo) as number, `${texto} sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ---------------------------------------------------------------------------
// Los distintivos de esquina y el botón de marca, en tema oscuro
// ---------------------------------------------------------------------------
//
// La paleta oscura ACLARA el rojo y el azul de marca para que despeguen del
// fondo negro, y al aclararlos el texto blanco de encima se queda sin
// contraste. Medido el 15-ago-2026, con blanco:
//
//     --corner-red   #f5474c . . . 3,57:1   (distintivo «Ganador»)
//     --corner-blue  #3b92f0 . . . 3,20:1   (el mismo, esquina azul)
//     --primary      #f5333a . . . 3,88:1   (todos los botones del sitio)
//
// 🪤 DOS COSAS QUE LA LISTA DE DEUDA TENÍA MAL. Primera: apuntaba el rojo y no
// el azul, y el AZUL ESTÁ PEOR. No salía porque las dos fichas que audita el
// e2e tienen ganador de la esquina roja — la deuda describía la muestra, no el
// sitio. Segunda: la pista era «--corner-red-foreground es el único hermano que
// sigue en blanco», y cambiar ese token solo no habría movido un píxel, porque
// NADIE lo consumía: tale-of-the-tape.tsx escribía `text-white` a pelo.
//
// Las tintas nuevas siguen el patrón que ya usaban los hermanos del desenlace
// (--win-foreground #052e16, --nc-foreground #451a03): una versión muy oscura
// del propio color, no un negro genérico.
describe("distintivos de esquina y botón: el texto encima cumple 4,5:1", () => {
  const PARES = [
    ["--corner-red", "--corner-red-foreground"],
    ["--corner-blue", "--corner-blue-foreground"],
    ["--primary", "--primary-foreground"],
  ] as const;

  for (const { nombre, tokens } of TEMAS) {
    for (const [fondo, tinta] of PARES) {
      it(`${tinta} sobre ${fondo} en tema ${nombre}`, () => {
        const ratio = contrastRatio(tokens[tinta], tokens[fondo]);
        expect(ratio, `faltan tokens: ${fondo}=${tokens[fondo]} ${tinta}=${tokens[tinta]}`).not.toBeNull();
        expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
      });
    }
  }

  // s22 (tanda 4, «cara-a-cara-unico»): BEFORE it read tale-of-the-tape.tsx and
  // demanded the «Ganador» badge consume --corner-*-foreground. That file is
  // gone: the one face-off (broadcast/face-off.tsx) marks the winner with the
  // ink seal «Gana …» of the system (.plate--win), never a corner colour: under
  // the blue corner a red «Gana» read as the red corner winning (DESIGN.md,
  // pelea). NOW (29-nov) it reads the .plate--win rule from retransmision.css,
  // resolves its two tokens and measures them, as the old one measured the
  // badge: change the seal's colours and this goes red. (The 28-nov version
  // only looked for the class name, and for a white-on-corner class face-off.tsx
  // never had: it could not fail.)
  it("el sello «Gana …» del cara a cara (.plate--win) cumple 4,5:1", () => {
    const cara = readFileSync(
      fileURLToPath(new URL("../components/broadcast/face-off.tsx", import.meta.url)),
      "utf8",
    );
    expect(cara, "face-off.tsx ya no marca al ganador con el sello").toContain("plate plate--win");

    const sistema = readFileSync(fileURLToPath(new URL("../app/retransmision.css", import.meta.url)), "utf8");
    const regla = extractBlock(sistema, ".plate--win");
    expect(regla, "retransmision.css no define .plate--win").not.toBeNull();
    const raiz: Record<string, string> = {};
    for (const m of (extractBlock(sistema, ":root") ?? "").matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      raiz[m[1]] = m[2].trim();
    }
    const color = (prop: string) => {
      // `(?:^|;)` so «color» does not match the end of «background-color».
      let v = new RegExp(String.raw`(?:^|;)\s*${prop}\s*:\s*([^;}]+)`).exec(regla as string)?.[1]?.trim() ?? "";
      for (let i = 0; i < 10; i += 1) {
        const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v);
        if (!ref) break;
        v = raiz[ref[1]] ?? "";
      }
      return v;
    };
    const fondo = color("background");
    const tinta = color("color");
    const ratio = contrastRatio(tinta, fondo);
    expect(ratio, `no se pudo medir .plate--win: color=${tinta} background=${fondo}`).not.toBeNull();
    expect(ratio as number).toBeGreaterThanOrEqual(4.5);
  });

  it("el punto del directo NO cuelga de --primary-foreground", () => {
    // `bg-primary-foreground` eran cuatro puntos pulsantes con un halo blanco
    // escrito a mano. Con la tinta oscura nueva se habrían vuelto puntos
    // NEGROS con halo blanco: el agujero simétrico de este arreglo. Un brillo
    // no es texto y no puede colgar del token del texto.
    for (const ruta of [
      "../components/live/live-banner.tsx",
      "../components/live/live-cta-button.tsx",
      "../app/eventos/[id]/page.tsx",
      "../app/ufc-hoy/page.tsx",
    ]) {
      const src = readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");
      expect(src, `${ruta} sigue usando bg-primary-foreground para el punto`).not.toContain(
        "bg-primary-foreground",
      );
    }
  });
});

// ---------------------------------------------------------------------------
// Los badges de desenlace de /enfrentamiento
// ---------------------------------------------------------------------------
//
// 🪤 EL HOVER OTRA VEZ. Los cinco desenlaces iban con `bg-primary/10
// text-primary`, un tinte TRANSPARENTE, y la Card que los contiene lleva
// `hover:bg-accent`: al pasar el ratón el fondo cambia bajo el badge y el ratio
// se hunde a 4,03-4,38 en varias ramas. axe no simula el puntero, así que no lo
// vio nadie — el mismo patrón que el chip «EN VIVO» de la cabecera.
//
// Con el badge SÓLIDO el fondo es opaco y el hover deja de importar: el ratio
// es el mismo en los dos estados y solo hay un número que vigilar. Además cada
// desenlace pasa a tener su color, que era la otra mitad del fleco.
describe("badges de desenlace: sólidos, y por eso inmunes al hover", () => {
  const SOLIDOS = [
    ["--corner-red", "--corner-red-foreground"],
    ["--corner-blue", "--corner-blue-foreground"],
    ["--nc", "--nc-foreground"],
  ] as const;

  for (const { nombre, tokens } of TEMAS) {
    for (const [fondo, tinta] of SOLIDOS) {
      it(`${tinta} sobre ${fondo} en tema ${nombre}`, () => {
        const ratio = contrastRatio(tokens[tinta], tokens[fondo]);
        expect(ratio).not.toBeNull();
        expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
      });

      it(`el badge ${fondo} se distingue de la tarjeta en tema ${nombre}`, () => {
        // 1.4.11: el badge es un elemento gráfico que transmite información, y
        // tiene que despegarse de la superficie sobre la que se apoya, tanto en
        // reposo (--card) como con el ratón encima (--accent).
        for (const superficie of ["--card", "--accent"] as const) {
          const ratio = contrastRatio(tokens[fondo], tokens[superficie]);
          expect(ratio, `${fondo} sobre ${superficie}`).not.toBeNull();
          expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL);
        }
      });
    }
  }

  // s22 (tanda 4): until 29-nov this read the shadcn badges («bg-win
  // text-win-foreground», «bg-nc text-nc-foreground») in matchup-client.tsx.
  // The rows of «Enfrentamientos previos» now carry the system's plates, both
  // opaque (retransmision.css: `.plate--win` ink on bg, `.plate--dim`
  // --plate-2), so it measures the same two things on them: solid plates, and
  // never a corner colour on the outcome.
  it("y el componente los consume: placas opacas, nada de tinte transparente", () => {
    const src = readFileSync(
      fileURLToPath(new URL("../components/matchup-client.tsx", import.meta.url)),
      "utf8",
    );
    const start = src.indexOf('className="hd__r"');
    expect(start, "la fila del historial directo (.hd__r)").toBeGreaterThan(-1);
    const row = src.slice(start, src.indexOf("</Link>", start));
    expect(row).toContain('"plate plate--win"');
    expect(row).toContain('"plate plate--dim"');
    expect(row).not.toMatch(/bg-\w+\/\d+/);
    // 🪤 Y NO puede volver el color de esquina: 'redWin' es la ranura del
    // formulario, no la esquina del combate, asi que pintarlo de rojo publica
    // un dato falso que cambia si intercambias a los dos luchadores.
    expect(row).not.toMatch(/plate--tally|plate--blue|corner-red|corner-blue/);
  });
});

// ---------------------------------------------------------------------------
// El hover de los botones primarios
// ---------------------------------------------------------------------------
//
// 🪤 EL AGUJERO SIMÉTRICO DEL ARREGLO DE LA TARDE, cazado por la revisión de
// después de desplegar. Al pasar --primary-foreground a tinta oscura, el reposo
// pasó a cumplir (4,84) y el HOVER se rompió: `hover:bg-primary/80` atenúa el
// rojo contra el fondo negro, y sobre ese rojo apagado la tinta oscura cae a
// 3,39. Antes era al revés — reposo 3,88 y hover 5,54 con el blanco.
//
// Y no hay tinta que salve las dos. Medido en tema oscuro sobre los tres
// fondos que genera el propio CSS del botón (#f5333a, /90 #de2f36, /80
// #c62b31):
//
//     #ffffff . . . 3,88 / 4,60 / 5,54     falla el reposo
//     #2a0407 . . . 4,84 / 4,08 / 3,39     falla el hover
//     #000000 . . . 5,42 / 4,57 / 3,79     falla el hover
//
// El problema no es la tinta: es que --primary en oscuro no aguanta que le
// bajen la opacidad. `hover:opacity-90` tampoco vale (4,11): atenúa el fondo
// mucho más que la tinta casi negra, que ya está pegada al negro del fondo.
//
// Por eso EL HOVER YA NO TOCA EL COLOR. Da el feedback con un anillo, como ya
// hace `focus-visible`, y el ratio del texto es el mismo en los dos estados:
// un único número que vigilar en vez de dos que se mueven en direcciones
// contrarias. Es la misma conclusión a la que se llegó con el chip «EN VIVO» y
// con los badges de desenlace, tres veces el mismo día.
describe("ningún estado del botón primario puede atenuar su fondo", () => {
  const FICHEROS = [
    "../components/ui/button.tsx",
    "../components/ui/badge.tsx",
    "../components/market-model-comparison.tsx",
    "../components/matchup/prediction-section.tsx",
    "../app/fighters/page.tsx",
    "../components/matchup-client.tsx",
  ];

  for (const ruta of FICHEROS) {
    it(`${ruta.split("/").pop()} no baja la opacidad de bg-primary al pasar el ratón`, () => {
      const src = readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");
      // Solo importa donde el texto va con --primary-foreground ENCIMA de
      // bg-primary sólido. `hover:bg-primary/10` de los botones con borde es
      // otro patrón: ahí la tinta es `text-primary` y el fondo es la tarjeta,
      // no el rojo. Meterlos en el mismo saco daría un rojo que no significa
      // nada, y una puerta que grita sin motivo se acaba silenciando.
      //
      // 🪤 SE MIRA CADA CADENA, NO CADA LÍNEA NI CADA `className=`. La primera
      // versión de este aserto filtraba las líneas que contuvieran "className"
      // y daba VERDE con el fallo puesto a mano en button.tsx, porque ahí las
      // clases viven dentro de un objeto `cva` y no hay ningún `className=`.
      // Un verificador que no caza su propio control negativo no verifica nada,
      // y hoy es la tercera vez que pasa.
      const cadenas = src.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? [];
      const culpables = cadenas
        .filter((cadena) => /text-primary-foreground/.test(cadena))
        .flatMap((cadena) => cadena.match(/hover:bg-primary\/\d+/g) ?? []);
      expect(
        culpables,
        `atenuar bg-primary en hover hunde el texto a 3,39:1 en oscuro; usa un anillo`,
      ).toEqual([]);
    });
  }

  it("y la tinta cumple sobre el fondo a plena opacidad, que ahora es el único", () => {
    for (const { nombre, tokens } of TEMAS) {
      const ratio = contrastRatio(tokens["--primary-foreground"], tokens["--primary"]);
      expect(ratio, `tema ${nombre}`).not.toBeNull();
      expect(ratio as number, `tema ${nombre}`).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    }
  });
});

/**
 * 🪤 EL FLECO QUE ESTE FICHERO NO VEÍA, con 59 tests suyos en verde.
 *
 * El 15-ago-2026 se auditó el contraste como no se había hecho nunca: con un
 * navegador de verdad, sobre 12 páginas de producción, PONIENDO EL RATÓN ENCIMA
 * de cada elemento que declara un estado hover y esperando a que la transición
 * de color terminase. Resultado: **183 incumplimientos**, y todos eran el mismo
 * par de colores repetido.
 *
 * Lo que nadie estaba mirando:
 *
 *   1. NO ERAN LOS TINTES. Todo el expediente hablaba de `bg-primary/N` con
 *      `text-primary` encima, y de multiplicar opacidades. Pero el par que
 *      fallaba era `text-primary` A PELO —sin tinte ninguno— sobre `--accent`
 *      y `--muted`, que son los fondos que se encienden al pasar el ratón por
 *      una fila o una tarjeta.
 *   2. EN REPOSO SOLO FALLABAN 4. Por eso ninguna auditoría anterior lo vio:
 *      todas medían la página quieta.
 *   3. Y NO SE ARREGLABA EN LOS FICHEROS. Eran 183 sitios con dos colores. Se
 *      arregla en el token o no se arregla: se aclaró `--primary` de #f5333a a
 *      #ff4f56, y los 183 se cerraron de una vez.
 *
 * La otra vía —oscurecer `--accent`— está descartada CON NÚMEROS: para llegar a
 * 4,5 hay que bajarlo a #191920, y entonces solo se distingue de `--card` en
 * 1,03, o sea que el hover deja de verse. Se movió el color que tenía sitio
 * para moverse.
 *
 * ⚠️ Este test es de TOKENS, no de render: caza que alguien vuelva a bajar el
 * rojo, que es la regresión probable. NO sustituye a medir en el navegador,
 * porque Tailwind v4 mezcla en oklab y aquí se calcula en sRGB (desvía
 * 0,02-0,03). Para lo mezclado, el auditor de navegador es el que manda.
 */
describe("🪤 texto de marca sobre los fondos que enciende el hover", () => {
  // Los cuatro fondos sobre los que vive `text-primary`, de peor a mejor. Los
  // dos primeros son los del hover, y son los que fallaban.
  const FONDOS = ["--accent", "--muted", "--card", "--background"] as const;

  for (const { nombre, tokens } of TEMAS) {
    for (const fondo of FONDOS) {
      it(`${nombre}: text-primary sobre ${fondo} llega a 4,5`, () => {
        const ratio = contrastRatio(tokens["--primary"], tokens[fondo]);
        expect(ratio, `${nombre} · ${fondo}`).not.toBeNull();
        expect(
          ratio as number,
          `${tokens["--primary"]} sobre ${tokens[fondo]} en tema ${nombre}. ` +
            `Si has cambiado --primary, mide TAMBIÉN en el navegador: ` +
            `este cálculo es sRGB y Tailwind mezcla en oklab.`,
        ).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
      });
    }
  }

  it("y --ring acompaña a --primary, que es el mismo color de marca", () => {
    // Si se cambia uno y no el otro, el anillo de foco deja de ser el color de
    // la casa y nadie se entera hasta verlo.
    for (const { nombre, tokens } of TEMAS) {
      expect(tokens["--ring"], `tema ${nombre}`).toBe(tokens["--primary"]);
    }
  });

  // Los colores de desenlace tienen DOS papeles: texto (el distintivo
  // «Victoria» del historial) y fondo (con --win-foreground encima). El hover
  // de la fila hunde el primero, y hasta el 15-ago-2026 nadie medía ese estado.
  for (const { nombre, tokens } of TEMAS) {
    for (const token of ["--win", "--loss", "--nc"] as const) {
      it(`${nombre}: ${token} como TEXTO aguanta el hover de la fila`, () => {
        const sobreMuted = contrastRatio(tokens[token], tokens["--muted"]);
        expect(sobreMuted, `${nombre} · ${token}`).not.toBeNull();
        expect(
          sobreMuted as number,
          `${tokens[token]} sobre --muted ${tokens["--muted"]} (tema ${nombre})`,
        ).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
      });
    }
  }
});

describe("🪤 el pie es negro en los DOS temas, así que su rojo tampoco cambia", () => {
  // 180 incumplimientos medidos con el ratón encima, uno por enlace del pie en
  // cada página: `hover:text-primary` cogía el rojo del tema activo y en claro
  // daba 3,55 sobre este negro. En reposo el pie cumple, por eso no se vio.
  it("--brand-ink-primary cumple sobre --brand-ink", () => {
    const ratio = contrastRatio(claro["--brand-ink-primary"], claro["--brand-ink"]);
    expect(ratio, "falta el token --brand-ink-primary en :root").not.toBeNull();
    expect(ratio as number).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
  });

  it("está registrado en @theme inline, sin lo cual la utilidad no existe", () => {
    // Un token que no se registra no genera clase: `hover:text-brand-ink-primary`
    // se quedaría sin efecto y el enlace no cambiaría de color al pasar por
    // encima. Falla en silencio, que es lo peor que puede hacer.
    expect(CSS).toContain("--color-brand-ink-primary: var(--brand-ink-primary)");
  });

  it("y el pie lo CONSUME, en vez de volver a colgarse de --primary", () => {
    const pie = readFileSync(
      fileURLToPath(new URL("../components/site-footer.tsx", import.meta.url)),
      "utf8",
    );
    // Solo los className, no el fichero entero: un vigilante que se lee a sí
    // mismo se pone rojo por su propio comentario (ya pasó con el chip).
    const clases = [...pie.matchAll(/className="([^"]+)"/g)].map((m) => m[1]).join(" ");
    // Remodelación s22 (28-nov): the footer is footer 3 of the system, «on air»
    // (.p3.air): its colours are the fixed air tokens, measured pair by pair in
    // contrast-retransmision.test.ts, and they do not change with the theme.
    expect(clases).toContain("p3 air");
    expect(clases, "el pie volvió a usar el rojo que cambia con el tema").not.toContain(
      "hover:text-primary",
    );
  });
});

// ---------------------------------------------------------------------------
// Los badges de promoción del historial (promotion-badge.ts)
// ---------------------------------------------------------------------------
//
// Bellator (ámbar) y Contender Series (violeta) son un TINTE al 15 % con el
// texto encima, y el tinte es transparente: el fondo real del badge es el
// color de la paleta mezclado con lo que haya DEBAJO. Y debajo hay tres cosas:
//
//   · la tabla del historial, que es `bg-card`;
//   · la misma fila con el ratón encima, `hover:bg-muted` — el badge no tiene
//     hover propio, pero la fila sí, y es el estado que axe no audita;
//   · el tile «Última pelea» del hero, que es PREMIUM_TILE: degradado de
//     --card a --muted/60 (/30 en oscuro) sobre --background.
//
// Los colores NO salen de globals.css sino de la paleta de Tailwind, que v4
// declara en oklch(): se leen de su theme.css y se pasan a sRGB. Y las clases
// se leen de promotionBadge(), no de una copia: si alguien cambia el tono en
// el helper, este test mide el nuevo.
const TAILWIND_THEME = readFileSync(
  createRequire(import.meta.url).resolve("tailwindcss/theme.css"),
  "utf8",
);

// `nombre` sale de /[a-z]+-\d+/ (ver tintedBadge), así que no hay nada que
// escapar antes de meterlo en la expresión.
function tailwindColor(nombre: string): string {
  const found = TAILWIND_THEME.match(
    new RegExp(String.raw`--color-${nombre}:\s*(oklch\([^)]*\))`),
  );
  expect(found, `no encuentro --color-${nombre} en tailwindcss/theme.css`).not.toBeNull();
  const hex = oklchToHex((found as RegExpMatchArray)[1]);
  expect(hex, `no sé convertir ${(found as RegExpMatchArray)[1]}`).not.toBeNull();
  return hex as string;
}

// De "bg-violet-500/15 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300"
// saca, para un tema, el color del tinte, su opacidad y el del texto.
function tintedBadge(className: string, tema: "claro" | "oscuro") {
  const prefijo = tema === "oscuro" ? "dark:" : "";
  const clases = className
    .split(/\s+/)
    .filter((clase) => (tema === "oscuro" ? clase.startsWith("dark:") : !clase.includes(":")))
    .map((clase) => clase.slice(prefijo.length));
  const fondo = clases
    .map((clase) => clase.match(/^bg-([a-z]+-\d+)\/(\d+)$/))
    .find((match) => match !== null);
  const texto = clases
    .map((clase) => clase.match(/^text-([a-z]+-\d+)$/))
    .find((match) => match !== null);
  expect(fondo, `sin tinte bg-<color>/<alpha> en tema ${tema}: ${className}`).toBeDefined();
  expect(texto, `sin text-<color> en tema ${tema}: ${className}`).toBeDefined();
  return {
    tinte: tailwindColor((fondo as RegExpMatchArray)[1]),
    alpha: Number((fondo as RegExpMatchArray)[2]) / 100,
    texto: tailwindColor((texto as RegExpMatchArray)[1]),
    clases: `${(fondo as RegExpMatchArray)[0]} ${(texto as RegExpMatchArray)[0]}`,
  };
}

describe("badges de promoción: el texto cumple 4,5:1 sobre su propio tinte", () => {
  const PROMOCIONES = ["Contender Series", "Bellator"] as const;

  for (const promotion of PROMOCIONES) {
    const { className } = promotionBadge({ origin: "espn", promotion });

    it(`${promotion} lleva un tinte propio en los dos temas, no el gris de los regionales`, () => {
      expect(className).not.toContain("bg-muted");
      expect(className).toMatch(/(^|\s)dark:bg-/);
      expect(className).toMatch(/(^|\s)dark:text-/);
    });

    for (const { nombre, tokens, alphaMuted } of TEMAS) {
      const { arriba, abajo } = superficies(tokens, alphaMuted);
      const debajo = [
        ["la tabla del historial (--card)", arriba],
        ["la fila con el ratón encima (--muted)", tokens["--muted"]],
        ["el pie del tile «Última pelea»", abajo],
      ] as const;

      for (const [donde, superficie] of debajo) {
        it(`${promotion} en tema ${nombre}, sobre ${donde}`, () => {
          const badge = tintedBadge(className, nombre);
          const fondo = blend(badge.tinte, superficie, badge.alpha);
          expect(fondo).not.toBeNull();
          const ratio = contrastRatio(badge.texto, fondo as string);
          expect(ratio).not.toBeNull();
          expect(
            ratio as number,
            `${badge.clases}: ${badge.texto} sobre ${fondo} (tema ${nombre})`,
          ).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
        });
      }
    }
  }
});

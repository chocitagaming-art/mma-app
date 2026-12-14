import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import AvisoLegalPage from "@/app/aviso-legal/page";
import CreditosPage from "@/app/creditos/page";
import PrivacidadPage, { metadata as privacidadMetadata } from "@/app/privacidad/page";

// 🪤 /privacidad AFIRMA COSAS, y el código las puede dejar falsas sin avisar.
//
// Pasó el 2-ago-2026 con /contacto (tres frases falsas el mismo día) y volvió a
// pasar con YouTube: UFC TV, el directo, /videos y los vídeos de los combates
// incrustan el reproductor de youtube-nocookie.com, y la página seguía diciendo
// «no hay nada que consentir» sin nombrar ni a YouTube ni a Google.
//
// Lo medido el 29-sep-2026 (maqueta-shorts/capturas/privacidad_medida.json):
// CERO cookies, pero el reproductor guarda datos en el navegador bajo
// youtube-nocookie.com (localStorage, IndexedDB y Cache Storage, ~16 KB) y se
// conecta con servidores de Google nada más cargarse, sin ningún clic.
//
// Aquí se RENDERIZA la página y se mira el texto que sale, no el fuente: un
// comentario en el .tsx no cuenta como aviso al visitante.

const SRC = new URL("../", import.meta.url);

// Las fuentes que acaban en la web: solo app/, components/ y lib/, sin tests.
// Un vigilante que se cuenta entre los vigilados no vigila nada.
function fuentesDe(rutaRelativa: string): Array<[string, string]> {
  const fuentes: Array<[string, string]> = [];
  for (const entrada of readdirSync(fileURLToPath(new URL(rutaRelativa, SRC)), {
    withFileTypes: true,
  })) {
    const hijo = `${rutaRelativa}${entrada.name}`;
    if (entrada.isDirectory()) {
      fuentes.push(...fuentesDe(`${hijo}/`));
    } else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name)) {
      fuentes.push([hijo, readFileSync(fileURLToPath(new URL(hijo, SRC)), "utf8")]);
    }
  }
  return fuentes;
}

const FUENTES = [...fuentesDe("app/"), ...fuentesDe("components/"), ...fuentesDe("lib/")];

// El texto visible: sin etiquetas y con los espacios de JSX colapsados.
//
// Remodelación s22: the pinned index (data-indice) repeats the headings of the
// points BEFORE the body, twice (phone and desktop). The checks below slice the
// text from one heading to the next («Datos de los deportistas» … «Tus
// derechos»), so they read the text without the index; the index has its own
// test at the end, on the raw HTML.
function textoDe(html: string): string {
  return html
    .replace(/<(nav|details)\b[^>]*data-indice[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const TERMINOS_YOUTUBE = "https://www.youtube.com/t/terms";
const PRIVACIDAD_GOOGLE = "https://policies.google.com/privacy";

describe("/privacidad cuenta lo que hace el reproductor de YouTube", () => {
  const html = renderToStaticMarkup(PrivacidadPage());
  const texto = textoDe(html);

  it("la web SÍ incrusta YouTube hoy (si deja de hacerlo, revisa esta página)", () => {
    const sitios = FUENTES.filter(([, fuente]) => fuente.includes("youtube-nocookie.com/embed"));
    expect(sitios.length).toBeGreaterThan(0);
  });

  it("ningún reproductor vuelve a youtube.com, la versión CON cookies", () => {
    // Esto es lo que sostiene la frase «medido, cero cookies». La CSP deja
    // enmarcar https://www.youtube.com, así que un cambio de dominio en
    // youtube-facade.tsx o en video-modal.tsx funcionaría igual en producción
    // y la página seguiría prometiendo lo que ya no es verdad. Enlazar a
    // youtube.com/watch sí vale: eso es salir de la web, no incrustar.
    const conCookies = FUENTES.filter(([, fuente]) =>
      /youtube\.com\/(embed|iframe_api)/.test(fuente),
    ).map(([ruta]) => ruta);
    expect(conCookies).toEqual([]);
  });

  it("nombra a YouTube, a Google y a quién lo presta en la UE", () => {
    expect(texto).toMatch(/YouTube/);
    expect(texto).toContain("Google Ireland Limited");
    expect(texto).toContain("youtube-nocookie.com");
  });

  it("enlaza los Términos de YouTube y la Política de Privacidad de Google", () => {
    expect(html).toContain(`href="${TERMINOS_YOUTUBE}"`);
    expect(html).toContain(`href="${PRIVACIDAD_GOOGLE}"`);
  });

  it("dice qué guarda el reproductor en el navegador, como se midió", () => {
    for (const almacen of ["localStorage", "IndexedDB", "Cache Storage"]) {
      expect(texto, `falta ${almacen}`).toContain(almacen);
    }
  });

  it("dice que se conecta con Google al cargarse, sin que el visitante pulse nada", () => {
    expect(texto).toMatch(/servidores de Google/);
    expect(texto).toMatch(/sin que (pulses|toques) nada/);
  });

  it("no afirma ya que no haya nada que consentir", () => {
    expect(texto).not.toMatch(/no hay nada que consentir/i);
  });

  it("sigue diciendo que no usa cookies, que es literalmente cierto (0 medidas)", () => {
    // Lo exige también e2e/routes.spec.ts (/no usa cookies/i).
    expect(texto).toMatch(/no usa cookies/i);
  });

  it("nombra a Wikimedia, que sirve los carteles de los eventos antiguos", () => {
    // 285 carteles de events.image_url vienen de upload.wikimedia.org
    // (medido el 30-sep-2026, del 12-jul-1996 al 9-ago-2025).
    expect(texto).toContain("upload.wikimedia.org");
  });

  it("no atribuye los carteles a ESPN: ESPN solo pone fotos de luchadores", () => {
    expect(texto).not.toMatch(/carteles \(ufc\.com y ESPN\)/);
    expect(texto).toMatch(/fotos de los luchadores \(ufc\.com y ESPN\)/);
  });

  it("cuenta las cookies que otros servidores mandan con sus imágenes", () => {
    // Medido el 30-sep-2026: WMF-Uniq (upload.wikimedia.org, 1 año, Chrome la
    // guarda), STYXKEY_region (www.ufc.com, 2 días, Chrome la rechaza) y
    // __cf_bm (sherdog.com, 30 min).
    for (const [servidor, cookie] of [
      ["upload.wikimedia.org", "WMF-Uniq"],
      ["www.ufc.com", "STYXKEY_region"],
      ["sherdog.com", "__cf_bm"],
    ]) {
      expect(texto, `falta ${servidor}`).toContain(servidor);
      expect(texto, `falta ${cookie}`).toContain(cookie);
    }
    expect(texto).toMatch(/Esta web no las lee ni las pone/);
  });

  it("el resumen avisa de que otros servidores sí pueden poner cookies", () => {
    // Solo la entradilla: el resto de la página ya nombra otros servidores.
    const inicio = texto.indexOf("Resumen:");
    const resumen = texto.slice(inicio, texto.indexOf("Lo que esta web NO hace", inicio));
    expect(resumen.length).toBeGreaterThan(0);
    expect(resumen).toMatch(/otros servidores.*cookie/);
  });

  it("el párrafo de imágenes nombra los servidores de los que se descargan", () => {
    const inicio = texto.indexOf("Imágenes de otros servidores.");
    const parrafo = texto.slice(inicio, texto.indexOf("Algunos de esos servidores", inicio));
    expect(inicio).toBeGreaterThan(-1);
    for (const servidor of [
      "ufc.com",
      "ESPN",
      "upload.wikimedia.org",
      "i.ytimg.com",
      "yt3.ggpht.com",
      "flagcdn.com",
    ]) {
      expect(parrafo, `falta ${servidor}`).toContain(servidor);
    }
  });

  it("dice que UFC TV y el directo se cargan solos y sin sonido, y los shorts no", () => {
    const inicio = texto.indexOf("Lo que se carga solo.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que espera a que pulses", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(vineta).toMatch(/UFC TV/);
    expect(vineta).toMatch(/directo de la velada/);
    expect(vineta).toMatch(/sin sonido/);
    // Since 30-sep-2026 (night) the home hero's shorts never start on their
    // own (the old components/home/shorts-hero.tsx: no autoStart): this line lied.
    expect(vineta).not.toMatch(/shorts/);
  });

  // s22, tanda 5 (29-nov): BEFORE, the hero's shorts were a YouTube player
  // that waited for «play» or «Siguiente» (these two tests pinned that). NOW
  // the shorts are the ticker's «▶ Shorts»: a monitor with the short's
  // thumbnail (from i.ytimg.com) that opens it on YouTube in another tab, no
  // player on the page. The text has to say that, and no longer the old one.
  it("los shorts de la cinta: la miniatura baja de YouTube y el reproductor solo se carga al pulsarla", () => {
    const inicio = texto.indexOf("Los shorts de la UFC.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que hace el reproductor", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(vineta).toMatch(/«▶ Shorts»/);
    expect(vineta).toMatch(/cinta/);
    expect(vineta).toMatch(/i\.ytimg\.com/);
    expect(vineta).toMatch(/en YouTube, en otra pestaña/);
    // Codex, 15-dic: since sh-1 (1-dic) the short plays IN the box, and the text still denied it.
    expect(readFileSync("src/components/broadcast/ticker-shorts.tsx", "utf8")).toContain("<ClickToPlay");
    expect(vineta).toMatch(/El reproductor solo se carga cuando pulsas la miniatura/);
    expect(vineta).not.toMatch(/no se carga ningún reproductor/);
    // glob-12: the button is not only on the home
    expect(vineta).toMatch(/en la portada, en la ficha de cada luchador y en \/en-vivo/);
  });

  it("ya no habla de los shorts de la cabecera con «play» y «Siguiente» dentro de la página", () => {
    expect(texto).not.toMatch(/shorts de la UFC de la cabecera/);
    expect(texto).not.toMatch(/en los shorts, también «Siguiente»/);
    expect(texto).not.toMatch(/Cuando un short acaba/);
    const inicio = texto.indexOf("Lo que espera a que pulses.");
    const vineta = texto.slice(inicio, texto.indexOf("Los shorts de la UFC.", inicio));
    expect(vineta).toMatch(/cuando pulsas «play»/);
    expect(vineta).not.toMatch(/short/);
  });

  it("la lista de servidores del reproductor nombra m.youtube.com (los iconos del de los shorts, medido en el QA)", () => {
    const inicio = texto.indexOf("Lo que hace el reproductor al cargarse");
    const vineta = texto.slice(inicio, texto.indexOf("Imágenes de otros servidores.", inicio));
    expect(inicio).toBeGreaterThan(-1);
    for (const servidor of [
      "www.youtube-nocookie.com",
      "googlevideo.com",
      "i.ytimg.com",
      "yt3.ggpht.com",
      "m.youtube.com",
    ]) {
      expect(vineta, `falta ${servidor}`).toContain(servidor);
    }
  });

  it("con menos movimiento no promete un reproductor cargado: no se carga ninguno hasta el toque", () => {
    // Under prefers-reduced-motion the turn manager (lib/playback-turn.ts)
    // mounts no iframe at all until the visitor taps a poster.
    expect(texto).not.toMatch(/se carga igual/);
    const inicio = texto.indexOf("Lo que se carga solo.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que espera a que pulses", inicio));
    expect(vineta).toMatch(
      /reducir el movimiento, no se carga ningún reproductor hasta que lo pulses/,
    );
  });

  // BEFORE: the list of embedded videos named the shorts. NOW they are not
  // embedded (a link to YouTube), so the list leaves them out.
  it("la lista de vídeos incrustados ya no nombra los shorts", () => {
    const inicio = texto.indexOf("Los vídeos: YouTube.");
    const parrafo = texto.slice(inicio, texto.indexOf("Lo que se carga solo.", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(parrafo).not.toMatch(/shorts/);
  });

  it("no promete que no haya cookies «ni propias ni de terceros»", () => {
    // Falso desde que se midió: Wikimedia, ufc.com y sherdog mandan la suya.
    expect(texto).not.toMatch(/ni propias ni de terceros/i);
  });

  it("ya no nombra OpenStreetMap ni /gimnasios, y nadie en la web llama a sus servidores", () => {
    // /gimnasios se quitó el 11-oct-2026: con él se fueron el mapa (las
    // teselas) y la consulta del servidor a Nominatim, los dos bajo
    // openstreetmap.org. Si algo vuelve a llamarlos, esta página tiene que
    // volver a contarlo.
    const osm = FUENTES.filter(([, fuente]) => /openstreetmap\.org/i.test(fuente)).map(
      ([ruta]) => ruta,
    );
    expect(osm).toEqual([]);
    expect(texto).not.toMatch(/OpenStreetMap|Nominatim/);
    expect(texto).not.toMatch(/\/gimnasios/);
  });

  it("Anthropic sigue en la lista por la explicación de la predicción, no por el Maestro", () => {
    // El Maestro se quitó el 11-oct-2026, pero /api/predict sigue mandando a
    // Anthropic los nombres y las estadísticas de los dos luchadores
    // (lib/prediction.ts) para redactar la explicación. Nada del visitante.
    const inicio = texto.indexOf("Quién más interviene");
    const proveedores = texto.slice(inicio, texto.indexOf("Algunos están fuera", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(proveedores).toMatch(/Anthropic — solo si pides una predicción/);
    expect(proveedores).toMatch(/nada tuyo/);
    expect(texto).not.toMatch(/Maestro/);
  });

  it("cuenta los careos y los pesajes entre los vídeos, y que esperan al clic", () => {
    expect(texto).toMatch(/careo oficial/);
    expect(texto).toMatch(/vídeo del pesaje/);
    const inicio = texto.indexOf("Lo que espera a que pulses.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que hace el reproductor", inicio));
    expect(vineta).toMatch(/careo oficial/);
    expect(vineta).toMatch(/pesaje/);
  });

  // [d-6] (8-dic-2026, revisión) La rueda de prensa también es un reproductor
  // de YouTube con miniatura de i.ytimg.com: en la ficha del evento, dentro de
  // «Vídeos de la velada» con el careo y el pesaje, y en la sala de /en-vivo.
  // Faltaba en la lista desde que entró (22-oct).
  it("[d-6] cuenta la rueda de prensa entre los vídeos, y que espera al clic", () => {
    const inicio = texto.indexOf("Los vídeos: YouTube.");
    const parrafo = texto.slice(inicio, texto.indexOf("se ven con el reproductor", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(parrafo).toMatch(/rueda de prensa/);
    const vineta = texto.slice(texto.indexOf("Lo que espera a que pulses."), texto.indexOf("Lo que hace el reproductor"));
    expect(vineta).toMatch(/rueda de prensa/);
  });

  it("en Chrome, lo del reproductor se borra con los datos de mmastatus.app", () => {
    // La maqueta se midió con la partición de terceros desactivada: no se
    // puede atribuir a «Chrome» sin más.
    expect(texto).not.toMatch(/medido el 29 de septiembre de 2026 en Chrome/);
    expect(texto).toMatch(/En Chrome.*dentro de los datos de mmastatus\.app/);
  });

  it("la metadescripción no resume la página como si YouTube no existiera", () => {
    expect(String(privacidadMetadata.description)).toMatch(/YouTube/);
  });

  it("la metadescripción dice «sin cookies» de esta web, no del navegador", () => {
    const descripcion = String(privacidadMetadata.description);
    expect(descripcion).not.toMatch(/sin cookies/);
    expect(descripcion).toMatch(/esta web no pone cookies/);
  });

  it("lleva la fecha del cambio", () => {
    // La del último cambio de la página. Hasta el 28-nov medía el 18-oct (los
    // vídeos del Salón y los enlaces a Instagram y X de la ficha, R8 y R6); el
    // 28-nov (s22 + c3) el canal para ejercer los derechos pasa del correo,
    // que rebota (mmastatus.app no tiene MX), al formulario de /contacto. El
    // 2-dic, los pósters de los reproductores pasan a ser la miniatura real.
    // El 8-dic [d-6], la rueda de prensa entra en la lista de vídeos. El
    // 10-dic [c3] vuelve el correo contacto@, que ya entrega (c8, ImprovMX),
    // junto al formulario en los puntos 5 y 6. El 14-dic [glob-12], fuera
    // /videos (es una pestaña de /tendencias desde el 29-nov). El 15-dic, el
    // short se ve dentro del recuadro.
    expect(texto).toContain("Última actualización: 15 de diciembre de 2026");
  });

  it("no nombra /videos, que ya no es una página: sus vídeos están en /tendencias (glob-12)", () => {
    expect(texto).not.toContain("/videos");
    expect(texto.match(/\/tendencias/g)?.length).toBeGreaterThanOrEqual(3);
  });

  // 2-dic-2026 (el dueño): el póster de las peleas del Salón, de UFC TV y del
  // directo es la miniatura real del vídeo (playback/poster-art.tsx), que se
  // descarga de i.ytimg.com. La página no puede seguir diciendo lo contrario.
  it("cuenta las peleas del Salón entre los vídeos, que esperan al clic CON su miniatura de YouTube", () => {
    expect(texto).toMatch(/Ala de Combate del Salón de la Fama se ven con el reproductor/);
    const inicio = texto.indexOf("Lo que espera a que pulses.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que hace el reproductor", inicio));
    expect(vineta).toMatch(/Ala de Combate del Salón de la Fama\s+se ve primero una miniatura/);
    expect(vineta).toMatch(/i\.ytimg\.com/);
    expect(texto).not.toMatch(/ni siquiera la miniatura/);
  });

  it("UFC TV y el directo: antes de cargarse se ve su miniatura, de i.ytimg.com", () => {
    const inicio = texto.indexOf("Lo que se carga solo.");
    const vineta = texto.slice(inicio, texto.indexOf("Lo que espera a que pulses.", inicio));
    expect(vineta).toMatch(/Hasta entonces se ve su miniatura, que se descarga de un servidor\s+de YouTube \(i\.ytimg\.com\)/);
  });
});

describe("/privacidad cuenta los enlaces a Instagram y X de la ficha", () => {
  const texto = textoDe(renderToStaticMarkup(PrivacidadPage()));

  it("la ficha SÍ enlaza a esas redes hoy (si deja de hacerlo, revisa esta página)", () => {
    const sitios = FUENTES.filter(([, fuente]) =>
      fuente.includes("<FighterSocialLinks"),
    ).map(([ruta]) => ruta);
    // d-7 (T0): the fighter page's header lives in secciones/cabecera.tsx.
    expect(sitios).toEqual(["app/fighters/[id]/secciones/cabecera.tsx"]);
  });

  it("los nombra entre los datos de los deportistas, con su origen", () => {
    const inicio = texto.indexOf("Datos de los deportistas");
    const punto5 = texto.slice(inicio, texto.indexOf("Tus derechos", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(punto5).toMatch(/Instagram y X tal como los publica ufc\.com/);
    // The links carry target="_blank": the visitor does not leave the site,
    // a new tab opens. The page has to say exactly that.
    expect(punto5).toMatch(/se abre en otra pestaña/);
    expect(punto5).not.toMatch(/sales de esta web/);
  });

  it("solo enlaces: nada de Instagram ni de X se incrusta en la web", () => {
    // Si un día se incrusta una publicación, el punto 4 tiene que contar lo
    // medido (como con YouTube) y esta prueba obliga a volver aquí.
    const incrustan = FUENTES.filter(([, fuente]) =>
      /instagram\.com\/embed|platform\.twitter\.com|platform\.x\.com|twitter-tweet|instagram-media/.test(
        fuente,
      ),
    ).map(([ruta]) => ruta);
    expect(incrustan).toEqual([]);
  });
});

describe("/aviso-legal dice con qué reproductor van los vídeos", () => {
  const html = renderToStaticMarkup(AvisoLegalPage());
  const texto = textoDe(html);

  it("los vídeos van con el reproductor oficial de YouTube y sus Términos, enlazados", () => {
    expect(texto).toMatch(/reproductor oficial de YouTube/);
    expect(html).toContain(`href="${TERMINOS_YOUTUBE}"`);
  });

  it("cuenta los careos y los pesajes entre los vídeos incrustados", () => {
    expect(texto).toMatch(/careo oficial/);
    expect(texto).toMatch(/vídeo del pesaje/);
    expect(texto).toMatch(/\/tendencias/);
  });

  it("[d-6] cuenta la rueda de prensa entre los vídeos incrustados", () => {
    const inicio = texto.indexOf("Los vídeos de YouTube que se ven aquí");
    const parrafo = texto.slice(inicio, texto.indexOf("reproductor oficial de YouTube", inicio));
    expect(parrafo).toMatch(/rueda de prensa/);
  });

  // BEFORE it counted the shorts among the embedded videos. NOW (s22, tanda 5)
  // they open on YouTube: out of that list, and said apart.
  it("los shorts van aparte de la lista de vídeos: el mismo reproductor, solo al pulsar", () => {
    const inicio = texto.indexOf("Los vídeos de YouTube que se ven aquí");
    const parrafo = texto.slice(inicio, texto.indexOf("reproductor oficial de YouTube", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(parrafo).not.toMatch(/shorts/);
    expect(texto).toMatch(/«▶ Shorts» de la cinta de resultados usa ese mismo reproductor, y solo cuando pulsas/);
    expect(texto).not.toContain("/videos");
  });

  it("cuenta las peleas del Salón de la Fama entre los vídeos incrustados", () => {
    expect(texto).toMatch(/Ala de Combate del Salón de la Fama\) se incrustan/);
  });

  it("lleva la fecha del cambio", () => {
    // Era el 18-oct; el 28-nov (s22 + c3) el contacto de los puntos 1, 3 y 7
    // pasa del correo, que rebota, al formulario. El 8-dic [d-6], la rueda de
    // prensa entra en la lista de vídeos incrustados. El 10-dic [c3] vuelve el
    // correo contacto@ (ya entrega, c8) junto al formulario, puntos 1 y 7.
    // El 15-dic, los shorts (se ven dentro) y fuera /videos.
    expect(texto).toContain("Última actualización: 15 de diciembre de 2026");
  });
});

// ── Remodelación s22 + c3 (28-nov-2026): one design for the three texts ──────
// On 28-nov contacto@mmastatus.app bounced (the domain had no MX record), so
// the three texts sent people only to the /contacto form. Since 9-dic (c8) the
// mailbox delivers (ImprovMX forwarding), and the LSSI asks for an e-mail in
// the legal notice: from 10-dic [c3] the texts give BOTH, the form and the
// address, each in its own link.
const CORREO = "contacto@mmastatus.app";
const MAILTO = `href="mailto:${CORREO}"`;

// The markup of the numbered point n (its <section id="punto-n">…</section>).
function puntoDe(html: string, n: number): string {
  const inicio = html.indexOf(`<section class="sec" id="punto-${n}"`);
  expect(inicio, `no hay punto ${n}`).toBeGreaterThan(-1);
  return html.slice(inicio, html.indexOf("</section>", inicio));
}

const PAGINAS = [
  { doc: "aviso", href: "/aviso-legal", render: () => AvisoLegalPage(), puntos: 8 },
  { doc: "privacidad", href: "/privacidad", render: () => PrivacidadPage(), puntos: 7 },
  { doc: "creditos", href: "/creditos", render: () => CreditosPage(), puntos: 0 },
] as const;

// Every <a …> opening tag of the markup, to look at its attributes together
// (React writes them in prop order, so a single regex would depend on it).
function enlacesDe(html: string): string[] {
  return html.match(/<a\b[^>]*>/g) ?? [];
}

describe("los tres textos legales: un solo diseño, el formulario y el correo como contacto", () => {
  for (const pagina of PAGINAS) {
    const html = renderToStaticMarkup(pagina.render());
    const texto = textoDe(html);
    const enlaces = enlacesDe(html);

    describe(pagina.href, () => {
      it("tiene un solo h1", () => {
        expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
      });

      it("[c3] el pie da el correo con su mailto, en un enlace aparte del formulario", () => {
        const inicio = html.indexOf("¿Dudas sobre este texto?");
        expect(inicio).toBeGreaterThan(-1);
        const pie = html.slice(inicio);
        const correo = pie.match(/<a\b[^>]*href="mailto:[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0];
        expect(correo, "el pie no enlaza ningún mailto").toBeTruthy();
        expect(correo).toContain(MAILTO);
        expect(textoDe(correo!)).toContain(CORREO);
        // Its own link: the form link keeps its exact name (the e2e looks it up
        // by role and name, and it must stay unique).
        expect(textoDe(correo!)).not.toMatch(/formulario/);
        // The same button as the form link: an inline link would not reach 32 px.
        expect(correo).toMatch(/class="btn btn--line"/);
        // Only mailto links to the one address.
        for (const a of enlaces.filter((e) => e.includes("mailto:"))) expect(a).toContain(MAILTO);
      });

      it("remite al formulario: «Escríbenos por el formulario de contacto»", () => {
        expect(texto).toContain("Escríbenos por el formulario de contacto");
        expect(enlaces.some((a) => a.includes('href="/contacto"'))).toBe(true);
      });

      it("las pestañas llevan a los tres textos y marcan el suyo", () => {
        const pestanas = html.match(/<nav\b[^>]*aria-label="Textos legales"[^>]*>[\s\S]*?<\/nav>/)?.[0];
        expect(pestanas, "no hay pestañas «Textos legales»").toBeTruthy();
        const suyas = enlacesDe(pestanas!);
        for (const otra of PAGINAS) {
          expect(suyas.some((a) => a.includes(`href="${otra.href}"`)), `falta ${otra.href}`).toBe(true);
        }
        const marcadas = suyas.filter((a) => a.includes('aria-current="page"'));
        expect(marcadas).toHaveLength(1);
        expect(marcadas[0]).toContain(`href="${pagina.href}"`);
      });

      it("el pie «¿Dudas sobre este texto?» enlaza los otros dos textos", () => {
        const inicio = html.indexOf("¿Dudas sobre este texto?");
        expect(inicio).toBeGreaterThan(-1);
        const pie = enlacesDe(html.slice(inicio));
        for (const otra of PAGINAS.filter((p) => p.href !== pagina.href)) {
          expect(pie.some((a) => a.includes(`href="${otra.href}"`)), `el pie no enlaza ${otra.href}`).toBe(true);
        }
      });

      if (pagina.puntos > 0) {
        it(`índice pegado con sus ${pagina.puntos} apartados numerados, enlazados a cada uno`, () => {
          const indice = html.match(/<nav\b[^>]*data-indice[^>]*>[\s\S]*?<\/nav>/)?.[0];
          expect(indice, "no hay índice").toBeTruthy();
          for (let n = 1; n <= pagina.puntos; n += 1) {
            expect(indice, `el índice no enlaza el punto ${n}`).toContain(`href="#punto-${n}"`);
            expect(html, `falta el apartado ${n}`).toContain(`id="punto-${n}"`);
          }
          expect(indice).not.toContain(`href="#punto-${pagina.puntos + 1}"`);
          expect(html).not.toContain(`id="punto-${pagina.puntos + 1}"`);
        });
      }
    });
  }
});

describe("/creditos: autor, licencia y «Ver en Commons» de cada foto", () => {
  const html = renderToStaticMarkup(CreditosPage());
  const enlaces = enlacesDe(html);

  it("cada foto dice su autor y enlaza su ficha en Commons con «Ver en Commons»", () => {
    const autores = textoDe(html).match(/Foto: /g) ?? [];
    expect(autores.length).toBeGreaterThanOrEqual(5);
    const commons = html.match(/<a\b[^>]*href="https:\/\/commons\.wikimedia\.org\/wiki\/File:[^"]*"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(commons).toHaveLength(autores.length);
    for (const enlace of commons) expect(textoDe(enlace)).toContain("Ver en Commons");
  });

  it("enlaza la licencia de cada foto con licencia Creative Commons", () => {
    expect(enlaces.filter((a) => a.includes("creativecommons.org/licenses/")).length).toBeGreaterThanOrEqual(5);
  });

  it("cada miniatura sale de /public: no se pinta un hueco", () => {
    const fotos = [...html.matchAll(/<img\b[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(fotos.length).toBeGreaterThanOrEqual(5);
    for (const foto of fotos) {
      expect(foto.startsWith("/"), foto).toBe(true);
      expect(existsSync(fileURLToPath(new URL(`../../public${foto}`, import.meta.url))), foto).toBe(true);
    }
  });
});

describe("[c3] el correo de contacto en los puntos que lo piden", () => {
  it("/aviso-legal punto 1 (identificación, LSSI) da el correo con mailto, además del formulario", () => {
    const punto = puntoDe(renderToStaticMarkup(AvisoLegalPage()), 1);
    expect(punto).toContain(MAILTO);
    expect(punto).toContain('href="/contacto"');
  });

  it("/aviso-legal punto 7 (propiedad intelectual) da el correo con mailto, además del formulario", () => {
    const punto = puntoDe(renderToStaticMarkup(AvisoLegalPage()), 7);
    expect(punto).toContain(MAILTO);
    expect(punto).toContain('href="/contacto"');
  });

  it("/privacidad punto 5 (datos de los deportistas) da el correo con mailto, además del formulario", () => {
    const punto = puntoDe(renderToStaticMarkup(PrivacidadPage()), 5);
    expect(punto).toContain(MAILTO);
    expect(punto).toContain('href="/contacto"');
  });

  it("/privacidad punto 6 (tus derechos) da el correo con mailto, además del formulario", () => {
    const punto = puntoDe(renderToStaticMarkup(PrivacidadPage()), 6);
    expect(punto).toContain(MAILTO);
    expect(punto).toContain('href="/contacto"');
  });

  it("/privacidad punto 7 (menores): un menor puede escribir por /contacto o al correo, y se borra igual", () => {
    // Since [c3] the mailbox is published, so "the only thing a minor could
    // send is a message through /contacto" stopped being true.
    const punto = textoDe(puntoDe(renderToStaticMarkup(PrivacidadPage()), 7));
    expect(punto).toMatch(/un mensaje por \/contacto o al correo: si nos damos cuenta/);
    expect(punto).not.toMatch(/mensaje por \/contacto:/);
  });

  it("/privacidad punto 4 (quién más interviene) cuenta quién lleva el correo: ImprovMX y Gmail", () => {
    // c8: contacto@ goes through the ImprovMX forwarder to a Gmail inbox. Both
    // handle the sender's address and message, so the list of providers is not
    // complete without them, and point 2 must not say it reaches the inbox directly.
    const texto = textoDe(renderToStaticMarkup(PrivacidadPage()));
    const inicio = texto.indexOf("Quién más interviene");
    const proveedores = texto.slice(inicio, texto.indexOf("Algunos están fuera", inicio));
    expect(inicio).toBeGreaterThan(-1);
    expect(proveedores).toMatch(/ImprovMX/);
    expect(proveedores).toMatch(/Gmail/);
    expect(proveedores).toMatch(/solo si escribes al correo/);
    const punto2 = textoDe(puntoDe(renderToStaticMarkup(PrivacidadPage()), 2));
    expect(punto2).not.toMatch(/llega al buzón del responsable/);
    expect(punto2).toMatch(/ImprovMX/);
  });
});

describe("[c3] el correo se escribe en un solo sitio", () => {
  it("contacto@mmastatus.app solo sale, literal, en components/legal-page.tsx", () => {
    // Every other source uses CONTACTO_EMAIL: if the address ever changes, it
    // changes in one place.
    const conCorreo = FUENTES.filter(([, fuente]) => fuente.includes(CORREO)).map(([ruta]) => ruta);
    expect(conCorreo).toEqual(["components/legal-page.tsx"]);
  });
});

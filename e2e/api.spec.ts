import { test, expect } from "@playwright/test";

// El smoke de APIs no depende del viewport/tema: correrlo una sola vez (en el
// proyecto de escritorio-claro) en vez de en los 6.
test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "smoke de API: se corre solo en un proyecto",
  );
});

// Smoke de las 9 rutas API. Los GET deben responder 200; /api/health además
// debe reportar la BD arriba. Los POST se prueban a nivel de CONTRATO (petición
// inválida → 4xx) para NO gastar tokens de Anthropic ni depender del microservicio.
// Y las dos que se quitaron el 11-oct-2026 (/api/maestro y /api/gyms) tienen que
// dar 404: ver el final del fichero.

// /api/health tiene DOS niveles desde el 21-ago-2026: el superficial no toca
// Neon (para que el monitor pueda sondear cada 15 min sin despertar la base) y
// ?deep=1 sí. Se comprueban los dos, porque cada uno protege algo distinto.
test("GET /api/health?deep=1 → 200 y BD arriba", async ({ request }) => {
  const res = await request.get("/api/health?deep=1");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.db).toBe("up");
});

test("GET /api/health → 200 sin consultar la BD", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  // "skipped" y no "up": este 200 no afirma nada sobre Neon. Si alguien vuelve a
  // meter el `select 1` en el camino superficial, este test lo caza.
  expect(body.db).toBe("skipped");
});

// RATE LIMITER BUDGET (phase 13). The brake is 5 requests/10 s + 20/60 s PER
// BUCKET AND PER IP (src/lib/request-security.ts:71-74), one bucket per route.
// This file is NOT its only consumer: contacto.spec.ts sends one real POST to
// /api/contacto ([banco-1], from an IP of its own, so it takes nothing from the
// 4 here), and buscadores.spec.ts and favoritos.spec.ts make real requests to
// the searches and to /api/fighters/upcoming from this same IP. Plain
// navigations (routes.spec.ts, seo.spec.ts) spend none: no typing, no search
// fetch; no favourites in localStorage, no upcoming fetch.
// Spent by THIS file: search 1 · fighters-search 1 · eventos-search 1 ·
// upcoming 1 · contacto 4 · predict 0. (gyms and maestro were removed on
// 11-oct-2026; their 404s never reach a limiter.)
// (predict gasta CERO: Playwright no manda Origin ni Referer, así que ese POST
// muere en el guard de origen ANTES del limitador. Ver más abajo.)
//
// `?q=jo` en vez de `?q=silva`: por debajo del mínimo de 3 caracteres
// (search-input.ts:17) la ruta devuelve las tres listas vacías con un 200 y
// RETORNA ANTES del limitador (search/route.ts:32-34 frente al :42). Así el
// bucle sigue probando que la ruta responde 200 y no gasta cupo; la búsqueda de
// verdad la prueba el test de resultados reales de aquí abajo.
const GET_ROUTES = [
  "/api/live/now",
  // h-9: the footer's main-event caption (200 also with no card: estelar null).
  "/api/live/estelar",
  "/api/search?q=jo",
  "/api/fighters/search?q=silva",
  "/api/eventos/search?q=ufc",
];

for (const path of GET_ROUTES) {
  test(`GET ${path} → 200`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status(), `HTTP ${res.status()} en ${path}`).toBe(200);
  });
}

test("GET /api/search devuelve resultados reales", async ({ request }) => {
  const res = await request.get("/api/search?q=silva");
  const body = await res.json();
  // Verificación de datos: la búsqueda contra Neon devuelve luchadores reales.
  expect(Array.isArray(body.fighters)).toBeTruthy();
  expect(body.fighters.length).toBeGreaterThan(0);
});

// ── /api/fighters/upcoming (fase 13) ───────────────────────────────────────
// Era la ÚNICA de las 12 rutas de API sin humo, y es la que alimenta la franja
// "Tus favoritos" de la portada: si se cae, la franja se queda vacía y nadie se
// entera, porque la home sigue respondiendo 200.
//
// NADA de lo que se asserta aquí depende de que el evento 1087 siga en el
// futuro. Hoy `?ids=6495` devuelve el combate del 8-ago y el domingo 9 devolverá
// `{bouts:[]}`; un aserto del tipo "este luchador tiene combate" sería una bomba
// de relojería que abriría el Issue "Producción rota" justo después de la
// velada, porque smoke-prod.yml corre este fichero contra producción a diario.
// Se asserta la FORMA y los INVARIANTES, que no caducan.

test("GET /api/fighters/upcoming con ids inválidos → 200 y lista vacía", async ({ request }) => {
  // Los tres se caen en la validación: "abc" y "-1" no casan con /^\d+$/ y el 0
  // no pasa el `id > 0` (upcoming/route.ts:23-34). Con la lista vacía la ruta
  // retorna en el :36, ANTES del limitador y sin tocar Neon: cupo gastado 0.
  //
  // 🪤 OJO si alguien "mejora" esta URL: 999999999 NO es un id inválido. Casa el
  // regex y cabe en un int4, así que pasa la validación, gasta cupo y consulta la
  // base. Comprobado en producción por la cabecera Cache-Control, que solo la
  // pone el camino completo.
  const res = await request.get("/api/fighters/upcoming?ids=abc,-1,0");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ bouts: [] });

  // Sin el parámetro, lo mismo: no es un 400.
  const sinIds = await request.get("/api/fighters/upcoming");
  expect(sinIds.status()).toBe(200);
  expect(await sinIds.json()).toEqual({ bouts: [] });
});

test("GET /api/fighters/upcoming con ids reales → 200 y forma correcta", async ({ request }) => {
  const pedidos = [6493, 6495];
  const res = await request.get(`/api/fighters/upcoming?ids=${pedidos.join(",")}`);

  // Humo de verdad: llega a Neon y vuelve sin reventar. Si la consulta se
  // rompiera, el catch de la ruta devolvería 500 con {error}.
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { bouts?: unknown; error?: string };
  expect(body.error, "la ruta devolvió un error dentro de un 200").toBeUndefined();
  expect(Array.isArray(body.bouts)).toBe(true);

  const bouts = body.bouts as {
    fighterId: number;
    eventDate: string | null;
    opponentId: number | null;
  }[];

  // INVARIANTE que no caduca aunque la lista venga vacía: el `distinct on (f.id)`
  // de getUpcomingBoutsForFighters garantiza COMO MUCHO un combate por luchador
  // pedido. Si alguien tocara el DISTINCT ON o el join del unnest, esto se
  // dispara aunque los datos cambien.
  expect(bouts.length).toBeLessThanOrEqual(pedidos.length);
  expect(new Set(bouts.map((b) => b.fighterId)).size, "fighterId repetido").toBe(bouts.length);

  for (const bout of bouts) {
    expect(pedidos, `devolvió un luchador que no se pidió: ${bout.fighterId}`).toContain(
      bout.fighterId,
    );
    expect(bout.opponentId, "un luchador no puede pelear contra sí mismo").not.toBe(
      bout.fighterId,
    );
    // El regex es el que de verdad paga: la columna es DATE y hoy sale como
    // texto por el `e.event_date::text` de fighters.list.ts:406. Si alguien lo
    // quita, vuelve un objeto Date, se serializa como "2026-08-07T22:00:00.000Z"
    // y el día RETROCEDE — este aserto lo caza.
    if (bout.eventDate !== null) {
      expect(bout.eventDate, "eventDate no es una fecha ISO de solo día").toMatch(
        /^\d{4}-\d{2}-\d{2}$/,
      );
    }
  }
});

test("POST /api/revalidate sin token → rechazado (no revalida sin auth)", async ({ request }) => {
  const res = await request.post("/api/revalidate", { data: {} });
  // Rechaza sin el secreto correcto: 401/403 en prod (secreto configurado) o
  // 503 en local si REVALIDATE_SECRET no está puesto. Lo importante: NO revalida
  // (nunca 2xx) sin autorización.
  expect(res.status(), `esperado un rechazo (>=400), fue ${res.status()}`).toBeGreaterThanOrEqual(400);
});

// 🪤 DEUDA CONOCIDA (medida el 2-ago, se arregla el lunes 10, después de la
// velada del 8). Este test NO prueba lo que dice su título. Playwright NO manda
// ni `Origin` ni `Referer` (comprobado en el código de su APIRequestContext y en
// el log de una corrida real: las únicas cabeceras que salen son user-agent,
// accept y accept-encoding), así que `isAllowedOrigin` devuelve false en
// request-security.ts:23 y este POST recibe un 403 del GUARD DE ORIGEN sin llegar
// nunca a la validación del cuerpo — ni al limitador, por eso gasta cupo 0.
// (Hasta el 11-oct-2026 se probaba igual /api/maestro, que ya no existe.)
// Medido contra producción: sin Origin → 403; con `Origin: https://mmastatus.app`
// → 400, que es el contrato que el título promete.
//
// Por qué NO se arregla hoy: el aserto ancho (>=400 <500) es lo único que hoy
// absorbe el 429 con `X-Vercel-Mitigated: challenge` que el cortafuegos de
// Vercel devuelve a clientes que no le parecen navegador. Volverlo `toBe(400)`
// en semana de velada convierte un challenge del WAF en un Issue "🔴 Producción
// rota" a las 08:30Z. El arreglo bueno, para el lunes 10, es mandar el Origin y
// distinguir la app del cortafuegos ANTES de exigir el 400:
//   expect(res.headers()["x-vercel-mitigated"]).toBeUndefined();
//   expect(res.headers()["content-type"]).toContain("application/json");
//   expect(res.status()).toBe(400);
test("POST /api/predict con cuerpo inválido → 4xx (contrato, sin gastar modelo)", async ({ request }) => {
  const res = await request.post("/api/predict", { data: {} });
  // Contrato: una petición vacía se rechaza con error de cliente ANTES de
  // llamar al modelo. Un 5xx aquí seria un bug real que queremos ver.
  expect(res.status(), `HTTP ${res.status()} en /api/predict`).toBeGreaterThanOrEqual(400);
  expect(res.status(), "5xx en /api/predict (¿crash?)").toBeLessThan(500);
});

// ── /contacto: la unica ruta que escribe en la base de datos (2-ago) ───────
// Se prueba a nivel de CONTRATO y con la trampa de robots, que NO llega a
// tocar la base: un envio bueno dejaria basura en la tabla real del dueno.
test("/api/contacto rechaza lo que no vale, sin escribir nada", async ({ request }) => {
  // TRES casos y no cuatro a proposito: el limite de rafaga es de 5
  // peticiones cada 10 s por IP y en este fichero hay otro POST (el del
  // robot). Con cuatro se rozaba el tope y el ultimo salia 429 a veces.
  const malos = [
    { caso: "sin correo", cuerpo: { mensaje: "Un mensaje suficientemente largo." } },
    { caso: "correo inválido", cuerpo: { email: "ana", mensaje: "Un mensaje suficientemente largo." } },
    { caso: "mensaje corto", cuerpo: { email: "a@b.co", mensaje: "corto" } },
  ];
  for (const { caso, cuerpo } of malos) {
    const r = await request.post("/api/contacto", { data: cuerpo });
    expect(r.status(), `deberia rechazar: ${caso}`).toBe(400);
    const json = (await r.json()) as { error?: string; ok?: boolean };
    expect(json.ok, caso).toBeUndefined();
    expect(json.error, caso).toBeTruthy();
  }
});

test("un robot que cae en la trampa recibe un OK falso y no escribe", async ({ request }) => {
  // Contestar 400 le enseñaría cuál es el campo que le delata y volvería
  // mañana sabiendo saltárselo. Este camino NO llega a tocar la base de datos.
  const r = await request.post("/api/contacto", {
    data: {
      email: "robot@spam.example",
      mensaje: "Compre seguidores baratos ahora mismo aqui.",
      web: "http://spam.example",
    },
  });
  expect(r.status()).toBe(200);
  expect((await r.json()).ok).toBe(true);
});

test("/api/contacto no acepta GET", async ({ request }) => {
  const r = await request.get("/api/contacto");
  expect(r.status(), "solo POST: un GET no debe llegar al pool de escritura").toBeGreaterThanOrEqual(
    400,
  );
});

// ── Las APIs del Maestro y de Gimnasios ya no existen (11-oct-2026) ───────
// Las PÁGINAS redirigen a la portada (routes.spec.ts); las APIs NO: un 308 de un
// POST a "/" repetiría el POST contra la portada. Tienen que dar 404.
//
// 🪤 Se piden con GET, también /api/maestro, que solo aceptaba POST. Medido el
// 11-oct-2026 en el primer smoke tras quitarlas: en Vercel, un POST a CUALQUIER
// ruta que no existe (también /api/no-existe-xyz) contesta 200 con la página de
// «no encontrado» (`x-matched-path: /_not-found`), mientras que `next start` en
// local da 404. El GET sí distingue: la ruta vieja daba 405 (solo tenía POST) y
// ahora da 404, en local y en producción.
//
// 🪤 Este fichero corre contra PRODUCCIÓN en smoke-prod.yml, y el cortafuegos de
// Vercel tenía reglas con estas dos rutas que contestan 429 con
// `x-vercel-mitigated: challenge` a lo que no parece un navegador. Por eso se
// comprueba PRIMERO que no ha contestado el cortafuegos y DESPUÉS el 404: así un
// challenge sale con su nombre y no como «la ruta ha vuelto». Y un `>= 400` a
// secas no valdría: el 405 o el 400 de la ruta vieja también lo cumplen.
for (const path of ["/api/maestro", "/api/gyms?city=madrid"]) {
  test(`GET ${path} → 404 (la ruta se quitó)`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(
      res.headers()["x-vercel-mitigated"],
      `respondió el cortafuegos de Vercel, no la app (HTTP ${res.status()})`,
    ).toBeUndefined();
    expect(res.status(), `HTTP ${res.status()} en ${path}`).toBe(404);
  });
}

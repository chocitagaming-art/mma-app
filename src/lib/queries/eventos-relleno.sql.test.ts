import { beforeEach, describe, expect, it, vi } from "vitest";

// [d-relleno] LAS VELADAS DE RELLENO QUE UFC.COM RETIRA NO SALEN EN «PASADOS».
//
// ufc.com anuncia semanas antes veladas sin un solo combate («UFC Fight Night:
// TBD vs. TBD») y a veces las retira sin más. La 1102 fue una: al llegar su
// fecha pasaba a «Pasados» vacía, con su «0 peleas», entre veladas de verdad.
// El dueño, el 6-dic-2026: «ocultarlas de "Pasados" (sin borrar)». Tampoco en
// los años del selector, en el buscador, en «Último evento» de la portada ni
// en el sitemap. La ficha /eventos/<id> sigue abriendo: no se borra nada.
//
// LA REGLA: fecha pasada (o sin fecha) Y ningún combate activo
// (`status IS DISTINCT FROM 'cancelled'`; NULL es activo). Un evento futuro
// sin combates (los «TBD vs. TBD» de febrero) sigue saliendo en «Próximos» y en
// el buscador: está anunciado de verdad.
//
// ⚠️ ESTE FICHERO SE PONE ROJO CON EL CÓDIGO ANTERIOR AL CAMBIO. Misma técnica
// que eventos-lista.sql.test.ts: el mock de `sql()` contesta según el TEXTO de
// la consulta, igual que Postgres, que solo esconde el relleno si se lo piden.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import sitemap from "@/app/sitemap";
import { sql } from "@/lib/db";
import { sinRellenoRetiradoSql } from "@/lib/event-tier";
import {
  getEventYears,
  getLastEventResults,
  getPastEvents,
  searchEvents,
} from "@/lib/queries/events";

const sqlMock = vi.mocked(sql);

const PIDE_SIN_RELLENO = (texto: string) =>
  texto.includes(sinRellenoRetiradoSql("e"));

const evento = (id: number, name: string, event_date: string, fight_count: string) => ({
  id,
  name,
  event_date,
  location: null,
  image_url: null,
  fight_count,
});

/** La de verdad: el sábado pasado, 14 combates activos. */
const VELADA = evento(1105, "UFC Fight Night: Adesanya vs. Kopylov", "2026-12-05", "14");
/** La retirada: ufc.com la quitó, pasó su fecha y se quedó sin combates. */
const RELLENO = evento(1102, "UFC Fight Night: TBD vs. TBD", "2026-11-28", "0");

function responder(texto: string): unknown[] {
  const sinRelleno = PIDE_SIN_RELLENO(texto);
  const eventos = sinRelleno ? [VELADA] : [RELLENO, VELADA];
  if (/count\(\*\)::text AS total/.test(texto)) {
    return [{ total: String(eventos.length) }];
  }
  if (/extract\(year FROM event_date\)/.test(texto)) {
    // Un año que solo tuviera relleno: sin el filtro aparece en el selector.
    return sinRelleno ? [{ year: 2026 }] : [{ year: 2027 }, { year: 2026 }];
  }
  if (/FROM fighters/.test(texto)) {
    return [];
  }
  if (/FROM fights fi\b/.test(texto) || /fight_forecasts/.test(texto)) {
    return [];
  }
  // «Último evento» toma el primero por fecha DESC: sin filtro, el relleno
  // (más reciente si se hubiera retirado el sábado) se quedaría la portada.
  if (/e\.status = 'completed'/.test(texto)) {
    return sinRelleno ? [VELADA] : [{ ...RELLENO, event_date: "2026-12-06" }, VELADA];
  }
  return eventos;
}

describe("[d-relleno] la velada de relleno retirada no sale en las listas", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((async (texto: string) =>
      responder(texto)) as unknown as typeof sql);
  });

  it("🔴 «Pasados» no enseña la 1102, y la velada de verdad sí", async () => {
    const { events, total } = await getPastEvents(1);
    expect(events.map((e) => e.id)).toEqual([1105]);
    // El conteo comparte WHERE: la paginación no cuenta lo que no se pinta.
    expect(total).toBe(1);
  });

  it("🔴 tampoco filtrando por año, y el año sigue siendo el primer parámetro", async () => {
    const { events, total } = await getPastEvents(1, 2026);
    expect(events.map((e) => e.id)).toEqual([1105]);
    expect(total).toBe(1);
    for (const [texto, params] of sqlMock.mock.calls) {
      expect(params?.[0]).toBe(2026);
      expect(PIDE_SIN_RELLENO(texto)).toBe(true);
    }
  });

  it("🔴 sin año, el filtro abarca las tres ramas del OR (va detrás del paréntesis)", async () => {
    await getPastEvents(1);
    for (const [texto] of sqlMock.mock.calls) {
      expect(texto).toMatch(
        /WHERE \(e\.event_date < CURRENT_DATE OR e\.event_date IS NULL\s+OR [\s\S]+\)\s+AND [\s\S]*AND NOT \(\(e\.event_date IS NULL/,
      );
    }
  });

  it("🔴 el selector de años no ofrece un año que solo tenga relleno", async () => {
    expect(await getEventYears()).toEqual([2026]);
  });

  it("🔴 el buscador no la encuentra", async () => {
    const resultados = await searchEvents("TBD");
    expect(resultados.map((e) => e.id)).toEqual([1105]);
  });

  it("🔴 «Último evento» de la portada no se la queda", async () => {
    const ultimo = await getLastEventResults();
    expect(ultimo?.id).toBe(1105);
  });

  it("🔴 el sitemap no la lista", async () => {
    const rutas = (await sitemap()).map((r) => r.url);
    expect(rutas.some((url) => url.endsWith("/eventos/1105"))).toBe(true);
    expect(rutas.some((url) => url.endsWith("/eventos/1102"))).toBe(false);
  });
});

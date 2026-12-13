// h-9 (owner, 3-dic-2026; maqueta-h9, option A «Rótulo de tele»): the main
// event as a TV caption on the right of the footer's «Volvemos el sábado».
// The route /api/live/estelar builds it on the server (lib/queries/estelar.ts:
// flags, country names and the headshot fallbacks stay there, out of the
// footer's JavaScript) and the footer only checks the answer and paints it.
// 🪤 This module is imported by the footer (client): keep it free of imports.

export type EstelarEsquina = {
  id: number;
  nombre: string;
  apellido: string;
  pais: string | null;
  /** ISO-2 code for flagcdn, or null. */
  bandera: string | null;
  record: string;
  /** «n.º 9», «Campeón» or null. */
  puesto: string | null;
  /** The face photo only (never a body shot), or null: then the silhouette. */
  foto: string | null;
  /** The photo is a rectangle with its backdrop (local-headshots.ts), not a cut-out bust. */
  fondo?: boolean;
};

export type Estelar = {
  eventId: number;
  fightId: number;
  /** «Peso Medio», already in Spanish (formatWeightClass). */
  division: string | null;
  asaltos: number | null;
  roja: EstelarEsquina;
  azul: EstelarEsquina;
  /** «Favorito de las casas», whole percentages adding up to 100. */
  casas: { roja: number; azul: number } | null;
};

export type ModoPie = "semana" | "directo";

export function puestoLabel(rank: number | null | undefined): string | null {
  if (rank == null) return null;
  return rank === 0 ? "Campeón" : `n.º ${rank}`;
}

/** The silhouette for a corner with no photo (or a broken one), by the division («Peso Gallo (F)»). */
export function siluetaDelPie(division: string | null): string {
  return `/fighters/silhouette-headshot-${division?.includes("(F)") ? "female" : "male"}.webp`;
}

export function partirNombre(name: string): { nombre: string; apellido: string } {
  const clean = name.trim().replace(/\s+/g, " ");
  const i = clean.indexOf(" ");
  return i < 0 ? { nombre: "", apellido: clean } : { nombre: clean.slice(0, i), apellido: clean.slice(i + 1) };
}

/** «Peso Medio · 5 asaltos», or the part that is known. */
export function metaEstelar(e: Pick<Estelar, "division" | "asaltos">): string {
  return [e.division, e.asaltos ? `${e.asaltos} asaltos` : null].filter(Boolean).join(" · ");
}

/** Which caption the footer shows: live, a card ahead, or none (the right side stays empty). */
export function modoDelPie({ live, hasCard }: { live: boolean; hasCard: boolean }): ModoPie | null {
  if (live) return "directo";
  return hasCard ? "semana" : null;
}

function esTexto(v: unknown): v is string {
  return typeof v === "string";
}
function textoONulo(v: unknown): boolean {
  return v === null || typeof v === "string";
}

function esEsquina(v: unknown): v is EstelarEsquina {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "number" &&
    esTexto(o.nombre) &&
    esTexto(o.apellido) &&
    esTexto(o.record) &&
    textoONulo(o.pais) &&
    textoONulo(o.bandera) &&
    textoONulo(o.puesto) &&
    textoONulo(o.foto) &&
    (o.fondo === undefined || typeof o.fondo === "boolean")
  );
}

/**
 * The footer's check of /api/live/estelar: a well-formed caption for THE card
 * the footer is talking about (/api/live/now's eventId), or null. Anything
 * else (an error page, another card, garbage) leaves the right side empty.
 */
export function leerEstelar(json: unknown, eventId: number | null): Estelar | null {
  if (!json || typeof json !== "object") return null;
  const e = (json as { estelar?: unknown }).estelar;
  if (!e || typeof e !== "object") return null;
  const o = e as Record<string, unknown>;
  if (o.eventId !== eventId || typeof o.fightId !== "number") return null;
  if (!textoONulo(o.division) || !(o.asaltos === null || typeof o.asaltos === "number")) return null;
  if (!esEsquina(o.roja) || !esEsquina(o.azul)) return null;
  const c = o.casas as { roja?: unknown; azul?: unknown } | null;
  if (c !== null && (typeof c !== "object" || typeof c.roja !== "number" || typeof c.azul !== "number")) return null;
  return e as Estelar;
}

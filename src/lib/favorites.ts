// Favoritos de luchadores guardados en localStorage (sin backend ni login: el
// usuario marca la estrella y el navegador recuerda). Lógica pura separada del
// hook para poder testearla con vitest (environment node, solo src/**/*.test.ts).

export type FavoriteFighter = {
  id: number;
  name: string;
  headshotUrl: string | null;
  // banderas (6-dic): para la bandera y el país de «Tus favoritos». Los
  // guardados antes no la tienen: la franja la pide a la web y la rellena
  // (syncNationalities, [b-favoritos] 7-dic).
  nationality?: string;
  // epoch ms de cuándo se marcó: orden de inserción estable para la franja.
  addedAt: number;
};

export const FAVORITES_STORAGE_KEY = "mma:favorites";
// El evento 'storage' del navegador solo se dispara en OTRAS pestañas; este
// CustomEvent sincroniza los componentes de la MISMA pestaña (estrella de la
// ficha, franja de la home y buscador conviviendo).
export const FAVORITES_CHANGED_EVENT = "mma:favorites-changed";
export const MAX_FAVORITES = 50;

// localStorage lo puede escribir cualquiera con acceso al navegador: solo se
// aceptan URLs https (o rutas relativas) de longitud acotada — una string
// arbitraria acabaría en el src de un <img> (beacon persistente).
function isValidHeadshotUrl(value: unknown): value is string | null {
  if (value === null) {
    return true;
  }
  return (
    typeof value === "string" &&
    value.length <= 600 &&
    (value.startsWith("https://") || value.startsWith("/"))
  );
}

function isValidEntry(value: unknown): value is FavoriteFighter {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "number" &&
    Number.isSafeInteger(entry.id) &&
    entry.id > 0 &&
    typeof entry.name === "string" &&
    entry.name.length > 0 &&
    entry.name.length <= 200 &&
    isValidHeadshotUrl(entry.headshotUrl) &&
    typeof entry.addedAt === "number"
  );
}

// Parseo defensivo: localStorage lo puede editar cualquiera (o corromperse).
// JSON inválido, formas inesperadas o entradas rotas se descartan sin lanzar.
export function parseFavorites(raw: string | null): FavoriteFighter[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<number>();
    const list: FavoriteFighter[] = [];
    for (const entry of parsed) {
      if (isValidEntry(entry) && !seen.has(entry.id)) {
        seen.add(entry.id);
        list.push({
          id: entry.id,
          name: entry.name,
          headshotUrl: entry.headshotUrl,
          ...validNationality(entry.nationality),
          addedAt: entry.addedAt,
        });
      }
    }
    return list.slice(0, MAX_FAVORITES);
  } catch {
    return [];
  }
}

// Texto corto o nada: localStorage lo puede escribir cualquiera.
function validNationality(value: unknown): { nationality?: string } {
  return typeof value === "string" && value.length > 0 && value.length <= 80 ? { nationality: value } : {};
}

export function isFavorite(list: FavoriteFighter[], id: number): boolean {
  return list.some((entry) => entry.id === id);
}

// Añade o quita al luchador. Al añadir con la lista llena se descarta el
// favorito más antiguo (mejor que ignorar el clic en silencio).
export function toggleFavorite(
  list: FavoriteFighter[],
  fighter: { id: number; name: string; headshotUrl: string | null; nationality?: string | null },
  now: number = Date.now(),
): FavoriteFighter[] {
  if (isFavorite(list, fighter.id)) {
    return list.filter((entry) => entry.id !== fighter.id);
  }

  const next = [
    ...list,
    {
      id: fighter.id,
      name: fighter.name,
      headshotUrl: fighter.headshotUrl,
      ...validNationality(fighter.nationality),
      addedAt: now,
    },
  ];

  return next.length > MAX_FAVORITES ? next.slice(next.length - MAX_FAVORITES) : next;
}

export function serializeFavorites(list: FavoriteFighter[]): string {
  return JSON.stringify(list);
}

/** A fighter's country as the web answers it (/api/fighters/upcoming). */
export type FighterNationality = { fighterId: number; nationality: string };

/**
 * [b-favoritos] (the owner, 7-dic): the favourites saved before the 6-dic have
 * no nationality, so «Tus favoritos» painted them without a flag. The strip
 * asks the web for the country of the ones it paints and writes it here. The
 * web's value wins (the base can correct a country); with none, the saved one
 * stays. Returns THE SAME list when nothing changes, so nobody rewrites
 * localStorage (and wakes every listener) for nothing.
 */
export function syncNationalities(
  list: FavoriteFighter[],
  answer: readonly FighterNationality[],
): FavoriteFighter[] {
  const byId = new Map<number, string>();
  for (const row of answer) {
    const valid = validNationality(row.nationality).nationality;
    if (valid) byId.set(row.fighterId, valid);
  }
  let changed = false;
  const next = list.map((entry) => {
    const nationality = byId.get(entry.id);
    if (!nationality || nationality === entry.nationality) return entry;
    changed = true;
    return { ...entry, nationality };
  });
  return changed ? next : list;
}

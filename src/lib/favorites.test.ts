import { describe, expect, it } from "vitest";

import {
  MAX_FAVORITES,
  isFavorite,
  parseFavorites,
  serializeFavorites,
  syncNationalities,
  toggleFavorite,
  type FavoriteFighter,
} from "./favorites";

const jones: FavoriteFighter = {
  id: 1,
  name: "Jon Jones",
  headshotUrl: "https://example.com/jones.png",
  addedAt: 100,
};

describe("parseFavorites", () => {
  it("devuelve [] con null, vacío o JSON inválido", () => {
    expect(parseFavorites(null)).toEqual([]);
    expect(parseFavorites("")).toEqual([]);
    expect(parseFavorites("{no es json")).toEqual([]);
  });

  it("devuelve [] cuando el JSON no es un array", () => {
    expect(parseFavorites('{"id":1}')).toEqual([]);
  });

  it("acepta entradas válidas y descarta las corruptas", () => {
    const raw = JSON.stringify([
      jones,
      { id: "2", name: "Malo" }, // id no numérico
      { id: 3, name: "", headshotUrl: null, addedAt: 1 }, // nombre vacío
      { id: 4, name: "Sin foto", headshotUrl: null, addedAt: 2 },
      "basura",
    ]);
    expect(parseFavorites(raw)).toEqual([
      jones,
      { id: 4, name: "Sin foto", headshotUrl: null, addedAt: 2 },
    ]);
  });

  it("descarta headshotUrl que no sea https/ruta relativa o sea desmesurado", () => {
    const raw = JSON.stringify([
      { id: 1, name: "Beacon", headshotUrl: "http://atacante.example/p.gif", addedAt: 1 },
      { id: 2, name: "JS", headshotUrl: "javascript:alert(1)", addedAt: 2 },
      { id: 3, name: "Larguísima", headshotUrl: `https://x.example/${"a".repeat(700)}`, addedAt: 3 },
      { id: 4, name: "Válida", headshotUrl: "https://ufc.com/foto.png", addedAt: 4 },
      { id: 5, name: "Relativa", headshotUrl: "/fighters/silueta.png", addedAt: 5 },
    ]);
    expect(parseFavorites(raw).map((entry) => entry.id)).toEqual([4, 5]);
  });

  it("deduplica por id conservando la primera entrada", () => {
    const raw = JSON.stringify([jones, { ...jones, name: "Duplicado" }]);
    expect(parseFavorites(raw)).toEqual([jones]);
  });

  it("recorta al máximo permitido", () => {
    const many = Array.from({ length: MAX_FAVORITES + 5 }, (_, i) => ({
      id: i + 1,
      name: `Peleador ${i + 1}`,
      headshotUrl: null,
      addedAt: i,
    }));
    expect(parseFavorites(JSON.stringify(many))).toHaveLength(MAX_FAVORITES);
  });
});

describe("toggleFavorite", () => {
  it("añade cuando no está y quita cuando está", () => {
    const added = toggleFavorite([], jones, 100);
    expect(added).toEqual([jones]);
    expect(isFavorite(added, jones.id)).toBe(true);

    const removed = toggleFavorite(added, jones);
    expect(removed).toEqual([]);
    expect(isFavorite(removed, jones.id)).toBe(false);
  });

  it("no muta la lista original", () => {
    const original: FavoriteFighter[] = [jones];
    toggleFavorite(original, { id: 2, name: "Otra", headshotUrl: null });
    expect(original).toEqual([jones]);
  });

  it("con la lista llena descarta el favorito más antiguo", () => {
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => ({
      id: i + 1,
      name: `Peleador ${i + 1}`,
      headshotUrl: null,
      addedAt: i,
    }));
    const next = toggleFavorite(full, { id: 999, name: "Nuevo", headshotUrl: null }, 999);
    expect(next).toHaveLength(MAX_FAVORITES);
    expect(isFavorite(next, 1)).toBe(false); // el más antiguo cae
    expect(isFavorite(next, 999)).toBe(true);
  });
});

describe("serializeFavorites", () => {
  it("hace round-trip con parseFavorites", () => {
    const list = [jones];
    expect(parseFavorites(serializeFavorites(list))).toEqual(list);
  });
});

// banderas (the owner, 6-dic): «Tus favoritos» of the home shows each fighter's
// flag and country, so the favourite keeps the nationality when it is saved.
// The ones saved before have none (no flag until saved again).
describe("favoritos: la nacionalidad, para la bandera", () => {
  it("toggleFavorite guarda la nacionalidad si la trae", () => {
    const next = toggleFavorite([], { id: 9, name: "Ilia Topuria", headshotUrl: null, nationality: "Spain" }, 5);
    expect(next).toEqual([{ id: 9, name: "Ilia Topuria", headshotUrl: null, nationality: "Spain", addedAt: 5 }]);
  });

  it("parseFavorites la conserva, y descarta una que no es texto corto", () => {
    const raw = JSON.stringify([
      { id: 9, name: "Ilia Topuria", headshotUrl: null, nationality: "Spain", addedAt: 5 },
      { id: 10, name: "Raro", headshotUrl: null, nationality: { x: 1 }, addedAt: 6 },
      { id: 11, name: "Largo", headshotUrl: null, nationality: "x".repeat(200), addedAt: 7 },
    ]);
    expect(parseFavorites(raw)).toEqual([
      { id: 9, name: "Ilia Topuria", headshotUrl: null, nationality: "Spain", addedAt: 5 },
      { id: 10, name: "Raro", headshotUrl: null, addedAt: 6 },
      { id: 11, name: "Largo", headshotUrl: null, addedAt: 7 },
    ]);
  });
});

// [b-favoritos] (the owner, 7-dic): the favourites saved before the 6-dic have
// no nationality, so «Tus favoritos» painted them without a flag. The strip
// asks the web for the country of the ones it paints (in the same request as
// their next bout) and writes it back, so the next visit is instant.
describe("[b-favoritos] syncNationalities: rellena el país que falta", () => {
  const viejo = { id: 6493, name: "Charles Oliveira", headshotUrl: null, addedAt: 1 };

  it("rellena la nacionalidad de un favorito guardado sin ella", () => {
    const next = syncNationalities([viejo], [{ fighterId: 6493, nationality: "Brazil" }]);
    expect(next).toEqual([{ ...viejo, nationality: "Brazil" }]);
  });

  it("la de la web manda: corrige una guardada que ha cambiado en la base", () => {
    const guardado = { ...viejo, id: 6939, name: "Islam Dulatov", nationality: "Germany" };
    expect(syncNationalities([guardado], [{ fighterId: 6939, nationality: "Russia" }])).toEqual([
      { ...guardado, nationality: "Russia" },
    ]);
  });

  it("sin dato en la web conserva la guardada, y no toca a los demás", () => {
    const otro = { id: 2, name: "Otro", headshotUrl: null, nationality: "Spain", addedAt: 2 };
    const next = syncNationalities([viejo, otro], [{ fighterId: 999, nationality: "Peru" }]);
    expect(next).toEqual([viejo, otro]);
  });

  it("🪤 si no cambia nada devuelve LA MISMA lista (no reescribe localStorage en bucle)", () => {
    const lista = [{ ...viejo, nationality: "Brazil" }];
    expect(syncNationalities(lista, [{ fighterId: 6493, nationality: "Brazil" }])).toBe(lista);
    expect(syncNationalities(lista, [])).toBe(lista);
  });

  it("descarta lo que no es texto corto (la respuesta tampoco se fía)", () => {
    const next = syncNationalities(
      [viejo],
      [{ fighterId: 6493, nationality: "x".repeat(200) }, { fighterId: 6493, nationality: 5 as unknown as string }],
    );
    expect(next).toEqual([viejo]);
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

// construirEstelar lives next to its queries (lib/queries/estelar.ts): no
// database and no Next cache here.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: never[]) => unknown) => fn }));

import {
  leerEstelar,
  metaEstelar,
  modoDelPie,
  partirNombre,
  puestoLabel,
  type Estelar,
} from "@/lib/footer-estelar";
import { construirEstelar } from "@/lib/queries/estelar";
import type { FightDetail, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// h-9 (owner, 3-dic): the footer's «Volvemos el sábado» band carries, on its
// right, the main event as a TV caption (maqueta-h9, option A). These are the
// pure pieces: what the route sends and what the footer accepts.

function fighter(over: Partial<NextEventHeroFighter> = {}): NextEventHeroFighter {
  return {
    id: 1,
    name: "Israel Adesanya",
    nickname: null,
    headshotUrl: "https://example.com/adesanya.png",
    nationality: "Nigeria",
    wins: 24,
    losses: 6,
    draws: 0,
    rank: 9,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    fullBodyUrl: "https://example.com/body.png",
    standingBodyUrl: null,
    ...over,
  };
}

function hero(over: Partial<NextEventHero> = {}): NextEventHero {
  return {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    eventDate: "2026-12-05",
    startTime: null,
    prelimsTime: null,
    earlyPrelimsTime: null,
    location: "Riad",
    imageUrl: null,
    broadcast: null,
    liveVideoId: null,
    liveVideoTitle: null,
    mainEvent: {
      fightId: 21245,
      weightClass: "Middleweight",
      red: fighter(),
      blue: fighter({
        id: 2,
        name: "Shara Magomedov",
        headshotUrl: null,
        nationality: "Russia",
        wins: 17,
        losses: 1,
        rank: 14,
      }),
    },
    ...over,
  };
}

const fight = { scheduledRounds: 5, oddsRed: 1.6, oddsBlue: 2.3 } as unknown as FightDetail;

describe("puestoLabel", () => {
  it("«n.º 9» for a ranked fighter, «Campeón» for the champion, null unranked", () => {
    expect(puestoLabel(9)).toBe("n.º 9");
    expect(puestoLabel(0)).toBe("Campeón");
    expect(puestoLabel(null)).toBeNull();
  });
});

describe("partirNombre", () => {
  it("the first word is the first name, the rest the surname", () => {
    expect(partirNombre("Shara Magomedov")).toEqual({ nombre: "Shara", apellido: "Magomedov" });
    expect(partirNombre("Junior dos Santos")).toEqual({ nombre: "Junior", apellido: "dos Santos" });
    expect(partirNombre("Shogun")).toEqual({ nombre: "", apellido: "Shogun" });
  });
});

describe("construirEstelar", () => {
  it("Adesanya contra Magomedov: both corners, the record, the place, the flag and the odds", () => {
    const e = construirEstelar(hero(), fight);
    expect(e).not.toBeNull();
    expect(e?.eventId).toBe(1105);
    expect(e?.fightId).toBe(21245);
    expect(e?.asaltos).toBe(5);
    expect(e?.roja).toMatchObject({
      id: 1,
      nombre: "Israel Adesanya",
      apellido: "Adesanya",
      pais: "Nigeria",
      bandera: "ng",
      record: "24-6-0",
      puesto: "n.º 9",
      foto: "https://example.com/adesanya.png",
    });
    expect(e?.azul).toMatchObject({ pais: "Rusia", bandera: "ru", record: "17-1-0", puesto: "n.º 14" });
    // 1/1.6 against 1/2.3, without the margin: 59 % to 41 %.
    expect(e?.casas).toEqual({ roja: 59, azul: 41 });
  });

  it("only the face photo travels, never a body shot (light images)", () => {
    const e = construirEstelar(hero(), fight);
    expect(JSON.stringify(e)).not.toContain("body.png");
    expect(e?.azul.foto).toBeNull();
  });

  it("no odds and no rounds without the fight's detail: the caption still goes", () => {
    const e = construirEstelar(hero(), null);
    expect(e?.casas).toBeNull();
    expect(e?.asaltos).toBeNull();
    expect(e?.roja.record).toBe("24-6-0");
  });

  it("no card, no main event or a rival still to be named: nothing to show", () => {
    expect(construirEstelar(null, null)).toBeNull();
    expect(construirEstelar(hero({ mainEvent: null }), null)).toBeNull();
    const tbd = hero();
    tbd.mainEvent!.blue = fighter({ id: null, name: "TBD" });
    expect(construirEstelar(tbd, fight)).toBeNull();
  });
});

describe("metaEstelar", () => {
  it("«Peso Medio · 5 asaltos» (the site's formatWeightClass), or what is known", () => {
    const e = construirEstelar(hero(), fight) as Estelar;
    expect(metaEstelar(e)).toBe("Peso Medio · 5 asaltos");
    expect(metaEstelar({ ...e, asaltos: null })).toBe("Peso Medio");
    expect(metaEstelar({ ...e, division: null, asaltos: 3 })).toBe("3 asaltos");
    expect(metaEstelar({ ...e, division: null, asaltos: null })).toBe("");
  });
});

describe("modoDelPie", () => {
  it("live → «directo», a card ahead → «semana», nothing else → null (the right side stays empty)", () => {
    expect(modoDelPie({ live: true, hasCard: false })).toBe("directo");
    expect(modoDelPie({ live: false, hasCard: true })).toBe("semana");
    expect(modoDelPie({ live: false, hasCard: false })).toBeNull();
  });
});

describe("leerEstelar", () => {
  const e = construirEstelar(hero(), fight) as Estelar;

  it("accepts the route's answer for the same card the footer talks about", () => {
    expect(leerEstelar({ estelar: e }, 1105)).toEqual(e);
  });

  it("refuses another card, a null, garbage or a broken corner", () => {
    expect(leerEstelar({ estelar: e }, 1106)).toBeNull();
    expect(leerEstelar({ estelar: null }, 1105)).toBeNull();
    expect(leerEstelar(null, 1105)).toBeNull();
    expect(leerEstelar("<html>", 1105)).toBeNull();
    expect(leerEstelar({ estelar: { ...e, azul: { nombre: 3 } } }, 1105)).toBeNull();
  });
});

describe("the footer's side stays light", () => {
  it("lib/footer-estelar.ts imports nothing (flags, odds and photos stay on the server)", () => {
    const code = readFileSync(fileURLToPath(new URL("./footer-estelar.ts", import.meta.url)), "utf8");
    expect(code).not.toMatch(/^import /m);
  });
});

import { describe, expect, it } from "vitest";

import { judgePlates, metBefore, otherMeetings, stickyBarCenter, stickyBarCorner } from "@/lib/fight-frame";

// pc-orden (owner, option A «Retransmisión», 8-dic-2026): the frame of every
// fight page — the judges as plates, the slim bar that stays on top while
// scrolling, and «Sus peleas entre ellos» without this very fight.

describe("judgePlates: las tarjetas de los jueces, en placas", () => {
  const cards = [
    { judgeName: "Sal D'Amato", redScore: 29, blueScore: 28 },
    { judgeName: "Derek Cleary", redScore: 27, blueScore: 30 },
    { judgeName: "Mike Bell", redScore: 28, blueScore: 28 },
  ];

  it("con ganador oficial: la nota con guion y el color de la esquina que el juez dio ganadora", () => {
    expect(judgePlates(cards, true)).toEqual([
      { key: "Sal D'Amato-0", judge: "Sal D'Amato", score: "29-28", corner: "red" },
      { key: "Derek Cleary-1", judge: "Derek Cleary", score: "27-30", corner: "blue" },
      { key: "Mike Bell-2", judge: "Mike Bell", score: "28-28", corner: null },
    ]);
  });

  it("🪤 sin ganador oficial no se afirma a quién fue cada nota: punto medio y sin color", () => {
    expect(judgePlates(cards.slice(0, 1), false)).toEqual([
      { key: "Sal D'Amato-0", judge: "Sal D'Amato", score: "29 · 28", corner: null },
    ]);
  });

  it("sin tarjetas, ninguna placa", () => {
    expect(judgePlates([], true)).toEqual([]);
  });
});

describe("stickyBarCenter: el centro de la barra fija", () => {
  const base = {
    state: "finished" as const,
    winnerName: "Ilia Topuria",
    method: "KO/TKO",
    endRound: 1,
    endTime: "2:27",
    start: null,
    eventDate: "2025-06-28",
  };

  it("terminada con ganador: «Gana Topuria», el reloj y el método con el asalto", () => {
    expect(stickyBarCenter(base, Date.UTC(2026, 11, 8))).toEqual({
      plate: "Gana Topuria",
      main: "2:27",
      sub: "KO/TKO · Asalto 1",
    });
  });

  it("terminada sin ganador (empate): placa «Empate»", () => {
    expect(stickyBarCenter({ ...base, winnerName: null, method: "Decision - Split" }, 0)?.plate).toBe("Empate");
  });

  it("🪤 nulo (CNC) sin ganador: «Sin resultado», nunca «Empate»", () => {
    expect(stickyBarCenter({ ...base, winnerName: null, method: "CNC", endRound: 2 }, 0)).toEqual({
      plate: "Sin resultado",
      main: "2:27",
      sub: "Asalto 2",
    });
  });

  it("🪤 anulado (Overturned, con o sin detalle): «Anulado», nunca «Empate»", () => {
    expect(stickyBarCenter({ ...base, winnerName: null, method: "Overturned", endRound: 3 }, 0)?.plate).toBe("Anulado");
    expect(
      stickyBarCenter({ ...base, winnerName: null, method: "Overturned - Guillotine Choke" }, 0)?.plate,
    ).toBe("Anulado");
  });

  it("sin ganador y sin método reconocible: sin placa", () => {
    expect(stickyBarCenter({ ...base, winnerName: null, method: null }, 0)?.plate).toBeNull();
  });

  it("por disputar con hora: la cuenta atrás «4d 16h»", () => {
    const now = Date.UTC(2026, 11, 8, 10, 0);
    const start = new Date(Date.UTC(2026, 11, 13, 2, 0));
    expect(stickyBarCenter({ ...base, state: "upcoming", winnerName: null, start }, now)).toEqual({
      plate: null,
      main: "4d 16h",
      sub: "Faltan",
    });
  });

  it("por disputar, a menos de un día: horas y minutos", () => {
    const now = Date.UTC(2026, 11, 12, 22, 30);
    const start = new Date(Date.UTC(2026, 11, 13, 2, 0));
    expect(stickyBarCenter({ ...base, state: "upcoming", winnerName: null, start }, now)?.main).toBe("3h 30m");
  });

  it("🪤 por disputar con la hora ya pasada (velada en marcha): nunca «Faltan 0h 0m»", () => {
    const start = new Date(Date.UTC(2026, 11, 12, 22, 0));
    const now = Date.UTC(2026, 11, 12, 23, 30);
    expect(
      stickyBarCenter({ ...base, state: "upcoming", winnerName: null, start, eventDate: "2026-12-12" }, now),
    ).toEqual({ plate: null, main: "Esta noche", sub: "Velada en marcha" });
  });

  it("🪤 por disputar con la hora pasada hace más de un día: la fecha y «Previa»", () => {
    const start = new Date(Date.UTC(2026, 11, 12, 22, 0));
    const now = Date.UTC(2026, 11, 14, 10, 0);
    expect(
      stickyBarCenter({ ...base, state: "upcoming", winnerName: null, start, eventDate: "2026-12-12" }, now),
    ).toEqual({ plate: null, main: "12 dic 2026", sub: "Previa" });
  });

  it("por disputar sin hora: la fecha, sin inventar una cuenta atrás", () => {
    expect(stickyBarCenter({ ...base, state: "upcoming", winnerName: null, start: null }, 0)).toEqual({
      plate: null,
      main: "28 jun 2025",
      sub: "Previa",
    });
  });

  it("en curso: placa «En curso», sin cifras", () => {
    expect(stickyBarCenter({ ...base, state: "live", winnerName: null }, 0)).toEqual({
      plate: "En curso",
      main: null,
      sub: null,
    });
  });

  it("cancelada: no hay barra", () => {
    expect(stickyBarCenter({ ...base, state: "cancelled" }, 0)).toBeNull();
  });
});

describe("otherMeetings: sus otras peleas entre ellos", () => {
  const meeting = (fightId: number, winnerId: number | null, method: string | null = "KO/TKO") => ({
    fightId,
    eventName: `UFC ${fightId}`,
    eventDate: "2025-01-01",
    winnerId,
    method,
    endRound: 1,
    endTime: "1:00",
    weightClass: null,
  });

  it("quita ESTE combate y los aún sin disputar", () => {
    const list = [meeting(30, null, null), meeting(20, 1), meeting(10, 2)];
    expect(otherMeetings(list, 20).map((m) => m.fightId)).toEqual([10]);
  });

  it("si solo se cruzaron esta vez, la lista queda vacía (el hueco desaparece)", () => {
    expect(otherMeetings([meeting(20, 1)], 20)).toEqual([]);
  });
});

describe("stickyBarCorner: el nombre de cada esquina en la barra fija", () => {
  it("combate pasado: solo el apellido y, debajo, la esquina (como la maqueta)", () => {
    expect(stickyBarCorner({ name: "Charles Oliveira", corner: "red", upcoming: false, record: "35-10-0" })).toEqual({
      name: "Oliveira",
      note: "Esquina roja",
    });
    expect(stickyBarCorner({ name: "Ilia Topuria", corner: "blue", upcoming: false, record: null })).toEqual({
      name: "Topuria",
      note: "Esquina azul",
    });
  });

  it("combate próximo: el apellido y el récord", () => {
    expect(stickyBarCorner({ name: "Charles Oliveira", corner: "red", upcoming: true, record: "37-11-0" })).toEqual({
      name: "Oliveira",
      note: "37-11-0",
    });
  });

  it("sin nombre: el que haya, nunca vacío", () => {
    expect(stickyBarCorner({ name: "", corner: "red", upcoming: true, record: null })).toEqual({ name: "", note: null });
  });
});

describe("metBefore: si ya se habían enfrentado (para la silueta)", () => {
  const m = (fightId: number) => ({
    fightId,
    eventName: "UFC 1",
    eventDate: "2025-01-01",
    winnerId: 1,
    method: "KO/TKO",
    endRound: 1,
    endTime: "1:00",
    weightClass: null,
  });
  it("otra pelea ya disputada: true", () => expect(metBefore([m(10), m(20)], 20)).toBe(true));
  it("solo esta: false", () => expect(metBefore([m(20)], 20)).toBe(false));
  it("🪤 la lectura falló (null): null, «no se sabe», nunca «aún no se han enfrentado»", () =>
    expect(metBefore(null, 20)).toBeNull());
});

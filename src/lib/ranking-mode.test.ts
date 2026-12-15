import { describe, expect, it } from "vitest";

import { rankingAnchorPrefix, rankingHashTarget, rankingModeHash } from "@/lib/ranking-mode";

// [dat-1] /clasificacion#meta: el enlace directo al ranking Meta (el dueño,
// 15-dic), #meta-<división> para ir a una división del Meta, y un enlace al
// libra por libra que, con el Meta en pantalla, vuelve a «Periodistas».
const anchors = {
  media: ["libra-por-libra", "libra-por-libra-femenino", "peso-ligero", "peso-pluma"],
  meta: ["peso-ligero", "peso-pluma"],
};

describe("rankingHashTarget", () => {
  it("#meta abre el Meta, arriba", () => {
    expect(rankingHashTarget("#meta", anchors, "media")).toEqual({ mode: "meta", anchor: null });
    expect(rankingHashTarget("#meta", anchors, "meta")).toEqual({ mode: "meta", anchor: null });
  });
  it("#meta-peso-ligero abre el Meta en su ligero", () => {
    expect(rankingHashTarget("#meta-peso-ligero", anchors, "media")).toEqual({ mode: "meta", anchor: "peso-ligero" });
  });
  it("#meta-<algo que el Meta no tiene> abre el Meta, arriba", () => {
    expect(rankingHashTarget("#meta-libra-por-libra", anchors, "media")).toEqual({ mode: "meta", anchor: null });
    expect(rankingHashTarget("#meta-", anchors, "media")).toEqual({ mode: "meta", anchor: null });
  });
  it("con el Meta en pantalla, #libra-por-libra (y el femenino) pasan a «Periodistas» y van a su ancla", () => {
    expect(rankingHashTarget("#libra-por-libra", anchors, "meta")).toEqual({ mode: "media", anchor: "libra-por-libra" });
    expect(rankingHashTarget("#libra-por-libra-femenino", anchors, "meta")).toEqual({
      mode: "media",
      anchor: "libra-por-libra-femenino",
    });
  });
  it("un ancla que el ranking en pantalla ya tiene no cambia nada: es el salto de siempre del navegador", () => {
    expect(rankingHashTarget("#peso-ligero", anchors, "meta")).toBeNull();
    expect(rankingHashTarget("#peso-ligero", anchors, "media")).toBeNull();
    expect(rankingHashTarget("#libra-por-libra", anchors, "media")).toBeNull();
  });
  it("sin hash, uno desconocido o uno roto: nada (y sin lanzar)", () => {
    expect(rankingHashTarget("", anchors, "media")).toBeNull();
    expect(rankingHashTarget("#", anchors, "media")).toBeNull();
    expect(rankingHashTarget("#otra-cosa", anchors, "media")).toBeNull();
    expect(rankingHashTarget("#%", anchors, "media")).toBeNull();
    expect(rankingHashTarget("#META", anchors, "media")).toBeNull();
  });
});

describe("rankingAnchorPrefix", () => {
  it("lo que la barra pone delante de la tarjeta: «#» en «Periodistas», «#meta-» en el Meta (y rankingHashTarget lo entiende)", () => {
    expect(rankingAnchorPrefix("media")).toBe("#");
    expect(rankingAnchorPrefix("meta")).toBe("#meta-");
    expect(rankingHashTarget(`${rankingAnchorPrefix("meta")}peso-ligero`, anchors, "media")).toEqual({
      mode: "meta",
      anchor: "peso-ligero",
    });
  });
});

describe("rankingModeHash", () => {
  it("el hash que deja cada ranking en la dirección", () => {
    expect(rankingModeHash("meta")).toBe("#meta");
    expect(rankingModeHash("meta", "peso-ligero")).toBe("#meta-peso-ligero");
    expect(rankingModeHash("media")).toBe("");
  });
});

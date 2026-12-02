import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";
import { MERGED_FIGHTERS, mergedFighterRedirects } from "@/lib/merged-fighters";

// u-i6b (2-dic-2026): a duplicate profile merged in the base into the one that
// stays (only Bruno Silva so far; the other four wait for their merge). Their URLs are indexed: without a redirect they would be
// a 404. A real 308 from next.config.ts (like /news and /videos).

describe("MERGED_FIGHTERS", () => {
  it("solo la fusión hecha: Bruno Silva, 9152 → 1807", () => {
    expect(MERGED_FIGHTERS).toEqual([{ from: 9152, to: 1807, name: "Bruno Silva" }]);
  });

  it("las cuatro fichas aún sin fusionar NO se redirigen (su página seguiría abriendo)", () => {
    const from = MERGED_FIGHTERS.map((pair) => pair.from);
    for (const id of [7250, 9133, 3653, 7247]) expect(from).not.toContain(id);
  });

  it("sin cadenas ni bucles: ningún destino es a la vez un origen, y ningún origen se repite", () => {
    const from = MERGED_FIGHTERS.map((pair) => pair.from);
    const to = new Set(MERGED_FIGHTERS.map((pair) => pair.to));
    expect(new Set(from).size).toBe(from.length);
    for (const id of from) expect(to.has(id)).toBe(false);
  });

  it("el homónimo real (7007, Bruno Silva «Blindado») nunca se redirige", () => {
    const ids = MERGED_FIGHTERS.flatMap((pair) => [pair.from, pair.to]);
    expect(ids).not.toContain(7007);
  });
});

describe("redirecciones de next.config", () => {
  it("/fighters/9152 es un 308 permanente a /fighters/1807, y así cada par", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(expect.arrayContaining(mergedFighterRedirects()));
    expect(redirects).toContainEqual({
      source: "/fighters/9152",
      destination: "/fighters/1807",
      permanent: true,
    });
    for (const { from, to } of MERGED_FIGHTERS) {
      const hit = redirects.filter((r) => r.source === `/fighters/${from}`);
      expect(hit).toHaveLength(1);
      expect(hit[0]).toMatchObject({ destination: `/fighters/${to}`, permanent: true });
    }
  });

  it("la redirección es exacta: /fighters/91520 o /fighters/1807 no se tocan", async () => {
    const redirects = await nextConfig.redirects!();
    const sources = redirects.map((r) => r.source);
    expect(sources).not.toContain("/fighters/1807");
    expect(sources.filter((s) => s.startsWith("/fighters/")).every((s) => /^\/fighters\/\d+$/.test(s))).toBe(true);
  });
});

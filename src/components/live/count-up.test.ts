import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CountUp, countDuration, countValueAt } from "@/components/live/count-up";

// t6-10 «Cifras que ruedan» (B6, tanda 6b). The figure counts up from the old
// value to the new one, ≤ 300 ms, only when it CHANGES on the client. The first
// render is the final value, so the server markup and hydration agree.

describe("CountUp", () => {
  it("SSR: el valor final está en el marcado (primer render = valor final)", () => {
    const html = renderToStaticMarkup(createElement(CountUp, { value: 47, className: "num" }));
    expect(html).toBe('<span class="num">47</span>');
  });

  it("SSR de cero: pinta 0, no un hueco", () => {
    expect(renderToStaticMarkup(createElement(CountUp, { value: 0 }))).toBe("<span>0</span>");
  });

  it("dura ≤ 300 ms, más cuanto más sube, y nada si no cambia", () => {
    expect(countDuration(5, 5)).toBe(0);
    expect(countDuration(5, 6)).toBeLessThanOrEqual(300);
    expect(countDuration(5, 6)).toBeLessThan(countDuration(5, 9));
    expect(countDuration(0, 500)).toBe(300);
    expect(countDuration(40, 30)).toBeLessThanOrEqual(300);
  });

  it("arranca en el valor viejo, acaba exacto en el nuevo y no se pasa", () => {
    expect(countValueAt(10, 20, 0)).toBe(10);
    expect(countValueAt(10, 20, 1)).toBe(20);
    expect(countValueAt(10, 20, 2)).toBe(20);
    const steps = [0, 0.1, 0.3, 0.5, 0.8, 1].map((k) => countValueAt(10, 20, k));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.every((v) => Number.isInteger(v) && v >= 10 && v <= 20)).toBe(true);
  });

  it("fuente: cliente, quieto con movimiento reducido, solo opacidad y sin dependencias del proyecto", () => {
    const src = readFileSync(join(process.cwd(), "src/components/live/count-up.tsx"), "utf8");
    expect(src).toMatch(/^"use client";/);
    expect(src).toContain("prefers-reduced-motion: reduce");
    // the small fade of the figure animates opacity only (DESIGN: transform/opacity)
    const keyframes = [...src.matchAll(/\{\s*(\w+)\s*:/g)].map((m) => m[1]);
    expect(src).toMatch(/\.animate\(\s*\[\s*\{\s*opacity/);
    expect(keyframes).not.toContain("filter");
    // nothing from the app: a client island this small must not drag lib/format or brand code
    expect([...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1])).toEqual(["react"]);
  });
});

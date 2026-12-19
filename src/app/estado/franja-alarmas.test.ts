import { readFileSync } from "node:fs";

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

import { estadoDomingo } from "@/app/directo/__fixtures__/escenas-1105";
import { PanelEstado } from "@/app/estado/panel";
import { resumirAlarmas, type IssueGh } from "@/lib/estado/alarmas";
import type { Estado } from "@/lib/estado/consulta";

// [sola-5] The strip «Alarmas de GitHub» inside the real panel (option B,
// maqueta-estado-b.html): between the plate and the verdict, and the verdict untouched.

const AHORA = new Date("2026-12-19T21:00:00Z");
// <b> and React's <!-- --> sit inside a sentence: they go without a space.
const texto = (s: string) =>
  s
    .replace(/<!-- -->|<\/?b\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const franja = (html: string) =>
  html.match(/<section class="dp-al[\s\S]*?<\/section>/)?.[0] ?? "";

/** The Sunday panel with everything fine: «Todo en orden». */
function estadoBien(): Estado {
  const e = estadoDomingo();
  return {
    ...e,
    nivel: "ok",
    bloques: e.bloques.map((b) => ({
      ...b,
      comprobaciones: b.comprobaciones.map((c) => ({
        ...c,
        nivel: "ok" as const,
      })),
    })),
  };
}
const pintar = (estado: Estado, issues: IssueGh[] | null) =>
  renderToStaticMarkup(
    h(PanelEstado, {
      estado,
      clave: "k-de-prueba",
      alarmas: resumirAlarmas(issues, AHORA),
    }),
  );

const abierta: IssueGh = {
  repo: "mma-ingesta",
  number: 171,
  title: "🔴 Monitor: la web tiene problemas",
  state: "open",
  labels: ["monitor"],
  createdAt: "2026-12-19T18:00:00Z",
  updatedAt: "2026-12-19T20:20:00Z",
  closedAt: null,
  comments: 1,
  url: "https://github.com/chocitagaming-art/mma-ingesta/issues/171",
};
const callada: IssueGh = {
  ...abierta,
  number: 170,
  state: "closed",
  closedAt: "2026-12-19T19:00:00Z",
  comments: 0,
  url: abierta.url.replace("171", "170"),
};

describe("[sola-5] la franja «Alarmas de GitHub» en /estado", () => {
  it("goes between the plate and the verdict, as its own section with an h2", () => {
    const html = pintar(estadoBien(), []);
    const [chapa, al, ver] = [
      'class="dp-chapa"',
      'class="dp-al',
      'class="dp-ver',
    ].map((s) => html.indexOf(s));
    expect(chapa).toBeGreaterThan(-1);
    expect(al).toBeGreaterThan(chapa);
    expect(ver).toBeGreaterThan(al);
    expect(franja(html)).toContain('aria-label="Alarmas de GitHub"');
    expect(franja(html)).toContain("<h2>Alarmas de GitHub</h2>");
  });

  it("sin_alarmas: «Ninguna sonando», the quiet line, the 7-day history and the drill in amber", () => {
    const f = franja(pintar(estadoBien(), [callada]));
    expect(f).toContain('class="dp-al dp-al--calma"');
    expect(texto(f)).toContain("Ninguna sonando");
    expect(texto(f)).toContain(
      "En 7 días sonó 1 y se calló sola: 1 Monitor: la web tiene problemas.",
    );
    expect(f).toContain(
      '<b class="ojo">Simulacro del correo: toca hacerlo</b>',
    );
    expect(f).not.toContain("dp-chk");
  });

  it("una_abierta: red strip, live plate «1 sonando», the row and its GitHub door in a new tab", () => {
    const f = franja(pintar(estadoBien(), [abierta]));
    expect(f).toMatch(/^<section class="dp-al" /);
    expect(f).toContain('class="plate plate--tally"');
    expect(texto(f)).toContain("1 sonando");
    expect(texto(f)).toContain(
      "Monitor: la web tiene problemas · falló 2 veces hace 3 h",
    );
    expect(f).toContain(
      'href="https://github.com/chocitagaming-art/mma-ingesta/issues/171" target="_blank" rel="noopener noreferrer"',
    );
  });

  it("veredicto_intacto: an open alarm leaves «Todo en orden» and «Lo que hay que mirar» as they were", () => {
    const sin = pintar(estadoBien(), []);
    const con = pintar(estadoBien(), [abierta]);
    const verdict = (s: string) =>
      s.match(/<section class="dp-ver[\s\S]*?<\/section>/)?.[0];
    expect(verdict(con)).toBe(verdict(sin));
    expect(con).toContain('data-nivel="ok"');
    expect(con).not.toContain("dp-mirar");
    // and a red base stays red with exactly its own count
    expect(verdict(pintar(estadoDomingo(), [abierta]))).toBe(
      verdict(pintar(estadoDomingo(), [])),
    );
  });

  it("veredicto_intacto: the guardian's /api/estado does not read GitHub", () => {
    const ruta = readFileSync("src/app/api/estado/route.ts", "utf8");
    expect(ruta).not.toMatch(/from "@\/lib\/estado\/(alarmas|github)"/);
    expect(ruta).toMatch(/from "@\/lib\/estado\/consulta"/);
  });

  it("siete_etiquetas: only amber open → amber strip and plate, no live dot", () => {
    const ambar: IssueGh = {
      ...abierta,
      repo: "mma-app",
      title: "🟠 Despliegue sin verificar",
      labels: ["despliegue-sin-verificar"],
      comments: 0,
    };
    const f = franja(pintar(estadoBien(), [ambar]));
    expect(f).toContain('class="dp-al dp-al--ojo"');
    expect(f).toContain('class="plate plate--ojo"');
    expect(f).not.toContain("dot--live");
  });

  it("github_no_contesta: «No se pudo comprobar» and never «Ninguna»; the rest of the panel the same", () => {
    const html = pintar(estadoBien(), null);
    const f = franja(html);
    expect(f).toContain('class="dp-al dp-al--sin"');
    expect(texto(f)).toContain("No se pudo comprobar");
    expect(texto(f)).not.toMatch(/ninguna/i);
    expect(texto(f)).toContain("Mirarlas en GitHub");
    expect(html.replace(f, "")).toBe(
      pintar(estadoBien(), []).replace(franja(pintar(estadoBien(), [])), ""),
    );
  });

  it("canario_en_marcha: the drill's row in grey inside a quiet strip, not «sonando»", () => {
    const canario: IssueGh = {
      ...abierta,
      number: 172,
      title: "🔴 Cron fallando — Alert self-test (canario)",
      labels: ["cron-failure"],
      createdAt: "2026-12-19T20:50:00Z",
      comments: 0,
    };
    const f = franja(pintar(estadoBien(), [canario]));
    expect(f).toContain('class="dp-al dp-al--calma"');
    expect(f).toContain('class="dp-chk off"');
    expect(texto(f)).toContain(
      "Simulacro en marcha: mira tu correo hace 10 min",
    );
    expect(texto(f)).toContain("Simulacro del correo: en marcha, hace 10 min.");
  });

  it("without the prop (old callers) there is no strip, and no block inside a <p>", () => {
    expect(
      renderToStaticMarkup(
        h(PanelEstado, { estado: estadoBien(), clave: "k" }),
      ),
    ).not.toContain("dp-al");
    for (const html of [
      pintar(estadoBien(), [abierta]),
      pintar(estadoBien(), null),
      pintar(estadoBien(), []),
    ]) {
      const malos = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].filter(
        (m) => /<(div|section|ul|ol|li|p|h\d)\b/.test(m[1]),
      );
      expect(malos).toEqual([]);
    }
  });
});

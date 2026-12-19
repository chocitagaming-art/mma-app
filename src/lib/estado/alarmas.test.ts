import { describe, expect, it } from "vitest";

import {
  hace,
  origen,
  resumirAlarmas,
  type IssueGh,
} from "@/lib/estado/alarmas";

// [sola-5] The cases of ARCHIVO/planes/sola-5-alarmas-2026-12-19/ficha.md, by name.

const AHORA = new Date("2026-12-19T19:00:00Z");
let n = 900;
const issue = (o: Partial<IssueGh>): IssueGh => {
  const number = o.number ?? ++n;
  return {
    repo: "mma-ingesta",
    number,
    title: "🔴 Cron fallando — Keep-alive prediction service",
    state: "closed",
    labels: ["cron-failure"],
    createdAt: "2026-12-19T10:00:00Z",
    updatedAt: "2026-12-19T10:00:00Z",
    closedAt: "2026-12-19T11:00:00Z",
    comments: 0,
    url: `https://github.com/chocitagaming-art/mma-ingesta/issues/${number}`,
    ...o,
  };
};
const leidas = (issues: IssueGh[], ahora = AHORA) => {
  const a = resumirAlarmas(issues, ahora);
  if (a.estado !== "leidas") throw new Error("expected leidas");
  return a;
};
const frase = (f: { antes: string; fuerte: string; despues: string }) =>
  f.antes + f.fuerte + f.despues;

// The real week (gh, mma-ingesta, read on 19-dic-2026): what /estado would have said at 19:00Z.
const SEMANA_REAL: IssueGh[] = [
  issue({
    number: 170,
    createdAt: "2026-12-19T17:43:00Z",
    closedAt: "2026-12-19T18:14:00Z",
    comments: 1,
  }),
  issue({
    number: 169,
    title: "🔴 Monitor: la web tiene problemas",
    labels: ["monitor"],
    createdAt: "2026-12-19T17:19:00Z",
    closedAt: "2026-12-19T18:18:00Z",
  }),
  issue({
    number: 168,
    createdAt: "2026-12-19T01:44:00Z",
    closedAt: "2026-12-19T07:44:00Z",
    comments: 2,
  }),
  issue({
    number: 167,
    title: "🔴 Monitor: la web tiene problemas",
    labels: ["monitor"],
    createdAt: "2026-12-18T17:39:00Z",
    closedAt: "2026-12-19T01:07:00Z",
  }),
  issue({
    number: 166,
    createdAt: "2026-12-18T17:38:00Z",
    closedAt: "2026-12-18T22:45:00Z",
  }),
  issue({
    number: 165,
    createdAt: "2026-12-18T01:46:00Z",
    closedAt: "2026-12-18T05:01:00Z",
  }),
  issue({
    number: 164,
    title: "🧪 ENSAYO del despertador: no pasa nada",
    labels: ["despertador"],
    createdAt: "2026-12-14T20:43:00Z",
    closedAt: "2026-12-14T20:44:00Z",
  }),
  issue({
    number: 162,
    title: "🔴 Cron fallando — Smoke: parseo contra fuentes reales",
    createdAt: "2026-12-12T02:36:00Z",
    closedAt: "2026-12-14T20:10:00Z",
  }),
  issue({
    number: 161,
    title: "🔴 Cron fallando — Guardian del estado",
    createdAt: "2026-12-06T18:12:00Z",
    closedAt: "2026-12-06T20:59:00Z",
  }),
];

describe("resumirAlarmas", () => {
  it("sin_alarmas: nothing open, nothing in 7 days → «ninguna», no rows", () => {
    const a = leidas([]);
    expect(a.abiertas).toEqual([]);
    expect(a.canario).toBeNull();
    expect(frase(a.historia)).toBe(
      "En 7 días ninguna ha sonado y se ha callado sola.",
    );
  });

  it("una_abierta: open 3 h ago with 1 comment → «falló 2 veces», «hace 3 h», red, with its link", () => {
    const a = leidas([
      issue({
        number: 171,
        state: "open",
        closedAt: null,
        createdAt: "2026-12-19T16:00:00Z",
        updatedAt: "2026-12-19T18:20:00Z",
        comments: 1,
      }),
    ]);
    expect(a.abiertas).toHaveLength(1);
    expect(a.abiertas[0]).toMatchObject({
      titulo: "Keep-alive prediction service · falló 2 veces",
      valor: "hace 3 h",
      nivel: "mal",
    });
    expect(a.abiertas[0].url).toContain("/issues/171");
    expect(a.abiertas[0].detalle).toContain("Issue #171 · mma-ingesta");
    expect(a.abiertas[0].detalle).toContain("hace 40 min");
  });

  it("se_calla_sola: the real week → 7 that went quiet by themselves, by origin, #162 included (opened before) and the rehearsal out", () => {
    const a = leidas(SEMANA_REAL);
    expect(a.abiertas).toEqual([]);
    expect(a.historia.fuerte).toBe("7 y se callaron solas");
    expect(a.historia.despues).toBe(
      ": 4 Keep-alive prediction service, 2 Monitor: la web tiene problemas, 1 Smoke: parseo contra fuentes reales.",
    );
  });

  it("siete_etiquetas: an open «despliegue-sin-verificar» is amber, a «produccion-rota» red; an unlabelled Issue is no alarm", () => {
    const a = leidas([
      issue({
        repo: "mma-app",
        title: "🟠 Despliegue sin verificar",
        labels: ["despliegue-sin-verificar"],
        state: "open",
        closedAt: null,
      }),
      issue({
        repo: "mma-app",
        title: "🔴 Produccion rota — el smoke ha fallado",
        labels: ["produccion-rota"],
        state: "open",
        closedAt: null,
      }),
      issue({
        title: "Una idea para la portada",
        labels: [],
        state: "open",
        closedAt: null,
      }),
    ]);
    expect(a.abiertas.map((f) => [f.titulo, f.nivel])).toEqual([
      ["Produccion rota — el smoke ha fallado", "mal"],
      ["Despliegue sin verificar", "aviso"],
    ]);
  });

  it("github_no_contesta: no answer → «sin», never «ninguna»", () => {
    expect(resumirAlarmas(null, AHORA)).toEqual({
      estado: "sin",
      url: "https://github.com/chocitagaming-art/mma-ingesta/issues",
    });
  });

  it("ensayos_fuera: «🧪» and «[ENSAYO]» do not count, open or closed", () => {
    const a = leidas([
      issue({
        title: "🧪 ENSAYO del despertador: no pasa nada",
        labels: ["despertador"],
        state: "open",
        closedAt: null,
      }),
      issue({
        title: "[ENSAYO] Cron fallando — Prueba",
        state: "open",
        closedAt: null,
      }),
      issue({ title: "🧪 ENSAYO otra vez", labels: ["despertador"] }),
    ]);
    expect(a.abiertas).toEqual([]);
    expect(a.historia.fuerte).toBe("ninguna ha sonado y se ha callado sola");
  });

  it("canario_en_marcha: open 10 min → grey «en marcha», not sounding; 25 h → amber «sin confirmar»", () => {
    const canario = (createdAt: string) =>
      issue({
        title: "🔴 Cron fallando — Alert self-test (canario)",
        state: "open",
        closedAt: null,
        createdAt,
      });
    const reciente = leidas([canario("2026-12-19T18:50:00Z")]);
    expect(reciente.abiertas).toEqual([]);
    expect(reciente.canario).toMatchObject({
      titulo: "Simulacro en marcha: mira tu correo",
      valor: "hace 10 min",
      nivel: "off",
    });
    expect(reciente.simulacro).toMatchObject({
      fuerte: "Simulacro del correo: en marcha",
      ambar: false,
    });
    const viejo = leidas([canario("2026-12-18T18:00:00Z")]);
    expect(viejo.canario).toMatchObject({
      titulo: "Simulacro sin confirmar: ¿te llegó el correo?",
      valor: "hace 25 h",
      nivel: "aviso",
    });
    // the footer says it too, in amber (Codex, 19-dic: it said «en marcha»)
    expect(viejo.simulacro).toMatchObject({
      fuerte: "Simulacro del correo: sin confirmar",
      despues: " (lanzado hace 25 h).",
      ambar: true,
    });
    expect(frase(viejo.historia)).not.toContain("Alert self-test");
  });

  it("canario_viejo_abierto: an old canary left open does not hide a later confirmed drill (Codex, 19-dic)", () => {
    const a = leidas([
      issue({
        title: "🔴 Cron fallando — Alert self-test (canario)",
        state: "open",
        closedAt: null,
        createdAt: "2026-12-01T10:00:00Z",
      }),
      issue({
        title: "🔴 Cron fallando — Alert self-test (canario)",
        labels: ["cron-failure", "correo-recibido"],
        createdAt: "2026-12-17T10:00:00Z",
        closedAt: "2026-12-17T19:00:00Z",
      }),
    ]);
    expect(a.canario).toBeNull();
    expect(a.simulacro).toMatchObject({ fuerte: "Simulacro del correo: confirmado", ambar: false });
  });

  it("canario_sin_etiqueta: anyone can open an Issue titled «Alert self-test» in a public repo; without an alarm label it is nothing", () => {
    const a = leidas([
      issue({
        title: "Alert self-test",
        labels: ["correo-recibido"],
        closedAt: "2026-12-19T10:00:00Z",
      }),
      issue({ title: "Alert self-test (canario)", labels: [], state: "open", closedAt: null }),
    ]);
    expect(a.canario).toBeNull();
    expect(a.simulacro.fuerte).toBe("Simulacro del correo: toca hacerlo");
  });

  it("etiquetas_raras: a label called «constructor» or «toString» is not an alarm (Codex, 19-dic)", () => {
    const a = leidas([
      issue({ labels: ["constructor"], state: "open", closedAt: null }),
      issue({ labels: ["toString", "__proto__"], state: "open", closedAt: null }),
    ]);
    expect(a.abiertas).toEqual([]);
  });

  it("fecha_futura: a closing date in the future (a wrong clock) counts neither as quiet nor as confirmed (Codex, 19-dic)", () => {
    const a = leidas([
      issue({ closedAt: "2026-12-20T10:00:00Z" }),
      issue({
        title: "🔴 Cron fallando — Alert self-test (canario)",
        labels: ["cron-failure", "correo-recibido"],
        closedAt: "2026-12-21T10:00:00Z",
      }),
    ]);
    expect(a.historia.fuerte).toBe("ninguna ha sonado y se ha callado sola");
    expect(a.simulacro.fuerte).toBe("Simulacro del correo: toca hacerlo");
  });

  it("simulacro_confirmado: last canary closed WITH «correo-recibido» 2 days ago → confirmed", () => {
    const a = leidas([
      issue({
        title: "🔴 Cron fallando — Alert self-test (canario)",
        labels: ["cron-failure", "correo-recibido"],
        closedAt: "2026-12-17T19:00:00Z",
      }),
    ]);
    expect(a.simulacro).toMatchObject({
      fuerte: "Simulacro del correo: confirmado",
      despues: " hace 2 días.",
      ambar: false,
    });
    expect(frase(a.historia)).toBe(
      "En 7 días ninguna ha sonado y se ha callado sola.",
    );
  });

  it("simulacro_viejo: confirmed 31 days ago, none, or closed WITHOUT the label → «toca hacerlo», amber", () => {
    const canario = (o: Partial<IssueGh>) =>
      issue({ title: "🔴 Cron fallando — Alert self-test (canario)", ...o });
    const viejo = leidas([
      canario({
        labels: ["cron-failure", "correo-recibido"],
        closedAt: "2026-11-18T19:00:00Z",
      }),
    ]);
    expect(viejo.simulacro).toMatchObject({
      fuerte: "Simulacro del correo: toca hacerlo",
      ambar: true,
    });
    expect(viejo.simulacro.despues).toContain(
      "el último confirmado, hace 31 días",
    );
    expect(leidas([]).simulacro).toMatchObject({
      fuerte: "Simulacro del correo: toca hacerlo",
      ambar: true,
    });
    const sinEtiqueta = leidas([canario({ closedAt: "2026-12-19T10:00:00Z" })]);
    expect(sinEtiqueta.simulacro.ambar).toBe(true);
    expect(sinEtiqueta.simulacro.despues).toContain(
      "ninguno confirmado todavía",
    );
  });

  it("an alarm closed more than 7 days ago no longer counts", () => {
    expect(leidas([SEMANA_REAL.at(-1) as IssueGh]).historia.fuerte).toBe(
      "ninguna ha sonado y se ha callado sola",
    );
  });
});

describe("hace / origen", () => {
  it("minutes, hours up to 48, then days", () => {
    expect(hace("2026-12-19T18:59:50Z", AHORA)).toBe("hace 1 min");
    expect(hace("2026-12-19T16:00:00Z", AHORA)).toBe("hace 3 h");
    expect(hace("2026-12-17T20:00:00Z", AHORA)).toBe("hace 47 h");
    expect(hace("2026-12-17T19:00:00Z", AHORA)).toBe("hace 2 días");
  });
  it("drops the emoji and «Cron fallando —»", () => {
    expect(origen("🔴 Cron fallando — Keep-alive prediction service")).toBe(
      "Keep-alive prediction service",
    );
    expect(origen("🟠 Calidad de datos: invariante rota")).toBe(
      "Calidad de datos: invariante rota",
    );
  });
});

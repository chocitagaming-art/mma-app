import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/app/en-vivo/actions", () => ({ refrescarDirecto: async () => ({ ok: true }) }));

import { AutoRefresh } from "@/components/live/auto-refresh";

// The freshness line of /en-vivo (tanda 6b, piece B8; final/v2/directo.html
// `.fresh`, DESIGN «Frescura: sin cifras»): a small bar that drains over the
// period (20 or 90 s) and restarts on every pass, with no seconds counter.
// The guards of s3 (refresh-backoff.test.ts) still read this same file.
//
// Amendment 11: data-fresh="run" only once mounted. The e2e
// directo-sin-recarga waits for it before jumping the clock; if the server
// already said «run», the jump could land before AutoRefresh mounted.
// Amendment 10: AutoRefresh owns ONE live region (the connection notice); the
// page's p.sr is the other one.

const source = readFileSync(fileURLToPath(new URL("./auto-refresh.tsx", import.meta.url)), "utf8");

describe("auto-refresh.tsx · the freshness line", () => {
  it("amendment 11 (source): data-fresh is «run» only behind `mounted`", () => {
    const attrs = source.match(/data-fresh=\{[^}]*\}|data-fresh="[^"]*"/g) ?? [];
    expect(attrs).toHaveLength(1);
    expect(attrs[0]).toMatch(/^data-fresh=\{mounted \? "run" : "[a-z]+"\}$/);
  });

  it("amendment 11 (render): the server render is not «run»", () => {
    const m = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 20 }));
    expect(m).toMatch(/data-fresh="[a-z]+"/);
    expect(m).not.toContain('data-fresh="run"');
  });

  it("no figures: the «Actualizado hace N s» counter is gone", () => {
    expect(source).not.toMatch(/Actualizado hace/);
    const m = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 20 }));
    expect(m).not.toMatch(/hace \d+ s/);
  });

  it("the drain bar is decoration and its period is the refresh period", () => {
    const live = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 20 }));
    expect(live).toMatch(/<span class="fresh__bar" aria-hidden="true"><span class="fg"><\/span><\/span>/);
    expect(live).toMatch(/--per:20s/);
    expect(renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 90 }))).toMatch(/--per:90s/);
  });

  it("the texts of the mock-up: 20 s during the night, 90 s before it starts", () => {
    const live = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 20 }));
    expect(live).toMatch(/<span class="fr-l">Próxima pasada en menos de 20(?:&nbsp;| )s<\/span>/);
    expect(live).toMatch(/<span class="fr-s">Pasada cada 20(?:&nbsp;| )s<\/span>/);
    // [n-18] No side promised: on 5-dic Fight Pass went 5-6 min BEHIND ESPN and on 12-dic the
    // owner's TV went AHEAD of it. The two may just not be in step.
    expect(live).not.toMatch(/1-2 min|por delante|por detrás/);
    expect(live).toContain("la tele puede no ir a la par");
    // P0-4's third pass (2-dic): the pass's words and the warning in boxes of their own, so a
    // very narrow line (901 px, five rounds) drops the pass's words WHOLE and keeps the warning.
    expect(live).toMatch(/<span class="fr-p"><span class="fr-l">[^<]*<\/span><span class="fr-s">[^<]*<\/span> · <\/span>/);
    expect(live).toContain('<span class="fr-w">la tele puede no ir a la par</span>');
    const pre = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 90 }));
    expect(pre).toMatch(/Comprueba de nuevo cada 90(?:&nbsp;| )s hasta que empiece/);
    expect(pre).not.toContain("la tele va");
  });

  it("amendment 10: exactly one live region, the connection notice, always in the DOM", () => {
    expect(source.match(/aria-live=/g) ?? []).toHaveLength(1);
    expect(source.match(/role="(?:status|alert|log)"/g) ?? []).toHaveLength(1);
    const m = renderToStaticMarkup(createElement(AutoRefresh, { intervalSeconds: 20 }));
    expect(m).toMatch(/<span role="status" aria-live="polite"><\/span>/);
  });

  it("the bar restarts on every pass: it is keyed by the time of the next one", () => {
    expect(source).toMatch(/<span className="fg" key=\{nextAt\}/);
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LiveError, { retryTicker } from "@/app/en-vivo/error";

// The error boundary of /en-vivo (tanda 6b, piece B10; final/errores.html,
// state «envivo», DESIGN «Reconectando con el directo»). It is the shared
// StatusScreen (kind="error") and it keeps what T3-A made it for: the page that
// stays open all night must never die on a hiccup of the database, so it tries
// again BY ITSELF every 15 s, and «Reintentar ahora» does it at once.
// vitest runs in node (no DOM): the markup is rendered on the server, and the
// timer is pinned on the source.

const reset = () => {};
const html = (props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(h(LiveError, { error: new Error("boom"), reset, ...props }));
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:;])/g, "$1").trim();
const h1s = (s: string) => [...s.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
const links = (s: string) =>
  [...s.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], label: text(m[2]) }));
const SRC = readFileSync(fileURLToPath(new URL("./error.tsx", import.meta.url)), "utf8");
// The code without its comments: what it does, not what it says.
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

describe("/en-vivo error.tsx: the screen", () => {
  const out = html();

  it("is the shared status screen, in its error state", () => {
    expect(out).toMatch(/<section class="[^"]*\best\b[^"]*" data-st="error"/);
  });

  it("has ONE h1: «Reconectando con el directo»", () => {
    expect(h1s(out)).toEqual(["Reconectando con el directo"]);
  });

  it("«Reintentar ahora» is a red button (it retries at once)", () => {
    expect(out).toMatch(/<button class="btn btn--go" type="button">[\s\S]*?Reintentar ahora<\/button>/);
  });

  it("says it tries again by itself «cada 15 segundos», and the tab can stay open", () => {
    expect(text(out)).toContain("Lo intentamos otra vez cada 15 segundos.");
    expect(text(out)).toContain("Esta pestaña puede quedarse abierta toda la velada.");
  });

  it("the monitor counts down from 15, and its name says it is automatic", () => {
    expect(out).toMatch(/<span class="num num-xl"[^>]*>15<\/span><small>segundos para reintentar<\/small>/);
    expect(out).toContain('aria-label="Reconectando con el directo: reintento automático cada 15 segundos"');
  });

  it("«Ver la cartelera» leads to today's card, which does not depend on this page", () => {
    expect(links(out)).toContainEqual({ href: "/ufc-hoy#cartelera", label: "Ver la cartelera" });
  });

  it("adds no live region: a countdown read out every second would be noise", () => {
    expect(out).not.toMatch(/aria-live|role="status"|role="timer"/);
  });

  it("shows the error code to quote only when Next gives one", () => {
    expect(out).not.toContain("<code>");
    const withDigest = html({ error: Object.assign(new Error("boom"), { digest: "3f9a2c1d" }) });
    expect(withDigest).toContain("<code>3f9a2c1d</code>");
  });

  it("speaks the vocabulary of DESIGN: «En directo», never «En vivo»", () => {
    expect(text(out)).not.toMatch(/En vivo/i);
  });
});

describe("/en-vivo error.tsx: it retries by itself (T3-A)", () => {
  it("is a Client Component", () => {
    expect(SRC).toMatch(/^"use client";/);
  });

  it("retries every 15 s with no click: a 15-second constant drives the timer", () => {
    expect(CODE).toMatch(/const RETRY_SECONDS = 15;/);
    expect(CODE).toMatch(/setInterval\(/);
    expect(CODE).toMatch(/clearInterval\(/);
  });

  it("retries with reset() (and with unstable_retry() when Next gives it: it fetches the segment again)", () => {
    expect(CODE).toMatch(/unstable_retry \?\? reset/);
    expect(CODE).toMatch(/onClick=\{retryNow\}/);
  });

  it("the timer is retryTicker (run below), and «Reintentar ahora» restarts ITS count", () => {
    expect(CODE).toMatch(/retryTicker\(RETRY_SECONDS,/);
    // retryNow must restart the ticker the interval uses, not only the number on screen.
    const retryNow = CODE.match(/const retryNow = \(\) => \{([\s\S]*?)\n {2}\};/)?.[1] ?? "";
    expect(retryNow).toMatch(/\.restart\(\)/);
  });

  it("still logs the error (the hook for monitoring)", () => {
    expect(CODE).toMatch(/console\.error\(error\)/);
  });

  it("keeps importing the route's eight sheets (directo-css guard)", () => {
    for (const sheet of [
      "cabecera",
      "duelo",
      "pelicula",
      "fila",
      "bandas",
      "sin",
      "cae",
      "pagina",
    ]) {
      expect(SRC).toMatch(new RegExp(`^import "\\./directo-${sheet}\\.css";$`, "m"));
    }
  });
});

// The countdown itself, RUN with a fake clock (not read off the source): what
// T3-A promises is that the page never dies in the night, so the retries must
// really come, every 15 s, and «Reintentar ahora» must start the 15 s again.
describe("/en-vivo error.tsx: retryTicker, on a fake clock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const start = () => {
    const ticks: number[] = [];
    const onRetry = vi.fn();
    const ticker = retryTicker(15, (n) => ticks.push(n), onRetry);
    return { ticks, onRetry, ticker };
  };

  it("counts down one per second: 14, 13… after the first seconds", () => {
    const { ticks, onRetry } = start();
    vi.advanceTimersByTime(3000);
    expect(ticks).toEqual([14, 13, 12]);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("retries once at 15 s and again at 30 s, and shows 15 again after each", () => {
    const { ticks, onRetry } = start();
    vi.advanceTimersByTime(14_999);
    expect(onRetry).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(ticks.at(-1)).toBe(15);
    vi.advanceTimersByTime(15_000);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(ticks.at(-1)).toBe(15);
  });

  it("keeps retrying all night: 40 retries in 10 minutes", () => {
    const { onRetry } = start();
    vi.advanceTimersByTime(10 * 60_000);
    expect(onRetry).toHaveBeenCalledTimes(40);
  });

  it("restart() at 6 s shows 15 and the next retry comes 15 s later, not 9", () => {
    const { ticks, onRetry, ticker } = start();
    vi.advanceTimersByTime(6000);
    ticker.restart();
    expect(ticks.at(-1)).toBe(15);
    vi.advanceTimersByTime(9000); // the old count would have fired here
    expect(onRetry).not.toHaveBeenCalled();
    expect(ticks.at(-1)).toBe(6);
    vi.advanceTimersByTime(6000);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("restart() half-way through a second still waits the full 15 s", () => {
    const { onRetry, ticker } = start();
    vi.advanceTimersByTime(6500);
    ticker.restart();
    vi.advanceTimersByTime(14_999);
    expect(onRetry).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("after stop(), no more ticks and no more retries", () => {
    const { ticks, onRetry, ticker } = start();
    vi.advanceTimersByTime(4000);
    ticker.stop();
    const seen = ticks.length;
    vi.advanceTimersByTime(60_000);
    expect(ticks).toHaveLength(seen);
    expect(onRetry).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

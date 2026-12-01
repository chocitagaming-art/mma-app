import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ResultDrop } from "./result-drop";

// «Lo que cae» (tanda 6b, piece B11): the client island and its sheet.
// The decision itself is tested in drop-memory.test.ts; here, what the island
// renders, what it may import, and that the sheet only moves the duel and the
// row while they carry data-cae.

const CWD = process.cwd();
const read = (rel: string) => readFileSync(join(CWD, rel), "utf8");
const SOURCE = read("src/components/live/result-drop.tsx");
const SHEET = read("src/app/en-vivo/directo-cae.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("ResultDrop: the island", () => {
  it("renders only a hidden anchor: the server markup never carries data-cae (a cold load never falls)", () => {
    const html = renderToStaticMarkup(
      createElement(ResultDrop, {
        rows: [
          { fightId: 7, state: "finished" },
          { fightId: 8, state: "live" },
        ],
        focusId: 7,
      }),
    );
    expect(html).toBe('<span hidden="" data-result-drop=""></span>');
    expect(html).not.toContain("data-cae");
  });

  // The behaviour of each pass (cache, focus, reduced motion, StrictMode, the
  // marks and their removal) is tested on planDrop and markDrops in
  // drop-memory.test.ts. Here only that the island is that and nothing else.
  it("is a client island whose layout effect is planDrop + markDrops, with the focus as a dependency", () => {
    expect(SOURCE).toMatch(/^"use client";/);
    expect(SOURCE).toMatch(/useLayoutEffect/);
    expect(SOURCE).toMatch(/planDrop\(decided\.current, rowsFromKey\(key\), focusId, sessionStore\(\), reducedMotion\(\)\)/);
    expect(SOURCE).toMatch(/markDrops\(/);
    expect(SOURCE).toMatch(/window\.setTimeout\(off, DROP_MS\)/);
    expect(SOURCE).toMatch(/\}, \[key, focusId\]\);/);
    // no decision of its own: no direct call to the memory nor its own marking
    expect(SOURCE).not.toMatch(/rememberAndDrop\(|setAttribute\(|dropTargets\(/);
  });

  it("reads reduced motion from the media query, and an unreadable one counts as reduced", () => {
    expect(SOURCE).toMatch(/matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/);
    expect(SOURCE).toMatch(/catch \{\s*return true;\s*\}/);
  });

  it("drags nothing heavy into the bundle: only react and ./drop-memory", () => {
    const imports = [...SOURCE.matchAll(/^import\s.*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["./drop-memory", "react"]);
  });
});

describe("directo-cae.css: what falls, and only while it falls", () => {
  /** Every selector list that sets an animation, with nesting left as written. */
  const animated = [...SHEET.matchAll(/([^{};]+)\{[^{}]*\banimation\s*:\s*(?!none)[^;}]+/g)].map((m) => m[1].trim());

  it("animates the duel and the row", () => {
    expect(animated.some((s) => /\.duel\[data-cae\]/.test(s))).toBe(true);
    expect(animated.some((s) => /\.fr\[data-cae\]/.test(s))).toBe(true);
  });

  it("every animation hangs from .dir and from a duel or row carrying data-cae", () => {
    expect(animated.length).toBeGreaterThan(0);
    const loose = animated
      .flatMap((s) => s.split(","))
      .map((s) => s.trim())
      .filter((s) => !/^\.dir\b/.test(s) || !/(\.duel|\.fr)\[data-cae\]/.test(s));
    expect(loose).toEqual([]);
  });

  it("the seal falls plate after plate, as in the mock-up (+560/700/820 ms)", () => {
    for (const ms of [560, 700, 820]) expect(SHEET).toContain(`${ms}ms`);
  });

  it("with reduced motion, nothing under data-cae moves", () => {
    const reduced = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/m.exec(SHEET.trim().replace(/\}\s*$/, ""));
    expect(reduced?.[1] ?? "").toMatch(/\[data-cae\][\s\S]*animation:\s*none/);
  });
});

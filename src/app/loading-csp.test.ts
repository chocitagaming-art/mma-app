import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Next 16.2 writes the <script> of a client chunk that only a loading.tsx
// pulls in WITHOUT the CSP nonce: loaded directly, /enfrentamiento asked for a
// chunk the CSP blocks (2-dic-2026: its skeleton drew DetailHeader → BackLink,
// "use client"). Nothing looked broken, but it is a CSP violation on every
// direct visit. This walks the static imports of every loading.tsx through the
// project's own files and fails if any of them is a client module.
//
// Packages (next/image, next/link…) are not followed: the layout already loads
// their chunks, so they go out with the nonce. Only our own "use client" files.

const SRC = path.join(process.cwd(), "src");
const APP = path.join(SRC, "app");

function findLoadings(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return findLoadings(full);
    return name === "loading.tsx" ? [full] : [];
  });
}

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.join(path.dirname(from), spec);
  else return null; // a package
  for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

// `import … from`, `export … from` (re-exports), a bare `import "x"` and a
// dynamic `import("x")` (next/dynamic too). Type-only imports carry no code.
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm;
const SIDE_EFFECT_IMPORT = /^\s*import\s+["']([^"']+)["']/gm;
const DYNAMIC_IMPORT = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
// The directive may come after line or block comments.
const USE_CLIENT = /^\s*(?:(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)\s*)*["']use client["']/;

/** Every client module reachable from `entry`, as the chain that reaches it. */
function clientChains(entry: string): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  const walk = (file: string, chain: string[]) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    const here = [...chain, path.relative(process.cwd(), file).replaceAll("\\", "/")];
    if (USE_CLIENT.test(source)) found.push(here.join(" → "));
    for (const re of [IMPORT, SIDE_EFFECT_IMPORT, DYNAMIC_IMPORT]) {
      for (const match of source.matchAll(re)) {
        const next = resolveImport(file, match[1]);
        if (next && /\.tsx?$/.test(next)) walk(next, here);
      }
    }
  };
  walk(entry, []);
  return found;
}

describe("los loading.tsx no cargan ningún componente cliente propio (CSP)", () => {
  const loadings = findLoadings(APP);

  it("encuentra los esqueletos (si no, esta prueba no vigila nada)", () => {
    expect(loadings.length).toBeGreaterThanOrEqual(10);
  });

  for (const file of loadings) {
    const name = path.relative(APP, file).replaceAll("\\", "/");
    it(`${name}: ningún "use client" entre sus imports`, () => {
      expect(clientChains(file)).toEqual([]);
    });
  }

  it("el detector lee todas las formas de traer un módulo y la directiva tras un comentario", () => {
    const specs = (source: string) =>
      [IMPORT, SIDE_EFFECT_IMPORT, DYNAMIC_IMPORT].flatMap((re) => [...source.matchAll(re)].map((m) => m[1]));
    expect(specs('import { A } from "@/a";')).toEqual(["@/a"]);
    expect(specs('import {\n  A,\n  B,\n} from "@/multi";')).toEqual(["@/multi"]);
    expect(specs('export { X } from "@/re";\nexport * from "./star";')).toEqual(["@/re", "./star"]);
    expect(specs('import "./side.css";')).toEqual(["./side.css"]);
    expect(specs('const L = dynamic(() => import("@/lazy"));')).toEqual(["@/lazy"]);
    expect(specs('import type { T } from "@/types";')).toEqual([]);
    expect(USE_CLIENT.test('/* licence\n   text */\n"use client";')).toBe(true);
    expect(USE_CLIENT.test("// note\n'use client';")).toBe(true);
    expect(USE_CLIENT.test('const s = "use client";')).toBe(false);
  });

  it("el detector sí ve un cliente: DetailHeader → BackLink", () => {
    const chains = clientChains(path.join(SRC, "components/broadcast/detail-header.tsx"));
    expect(chains.some((chain) => chain.endsWith("src/components/broadcast/back-link.tsx"))).toBe(true);
  });
});

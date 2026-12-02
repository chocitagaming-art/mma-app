import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// presupuesto (tanda 6b, B13): the layout's JS budget, guarded in vitest.
// e2e/presupuesto-layout.spec.ts measures the built layout chunk; this one says
// WHY it would grow, without a build:
// - lib/live-event.ts (the header's chip imports it: SiteHeader →
//   live-nav-chip → @/lib/live-event) imports nothing new, and nothing of
//   live-view*;
// - nothing the layout ships to the browser drags lib/format.ts,
//   lib/brand-mark.ts or the /en-vivo server chain;
// - no client component («use client») reaches lib/live-view.ts,
//   lib/live-extras.ts, lib/replay-velada.ts, lib/live-snapshot.ts or the
//   frozen events of lib/__fixtures__.
//
// The graph is read from the sources with a small resolver (`@/` → src/,
// relative paths, packages ignored). `import type` / `export type` and imports
// whose every name is `type` are left out: they never reach a bundle.

const SRC = fileURLToPath(new URL("..", import.meta.url));
const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];

function rel(file: string): string {
  return file.slice(SRC.length).replace(/\\/g, "/");
}

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null; // a package
  if (/\.(json|css)$/.test(spec)) return base;
  for (const ext of EXTENSIONS) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  throw new Error(`presupuesto: cannot resolve «${spec}» from ${rel(from)}`);
}

// `{ type A, type B }` is type-only; `{ type A, b }` is not.
function allTypes(clause: string): boolean {
  const braces = clause.match(/^\{([^}]*)\}$/);
  if (!braces) return false;
  const names = braces[1].split(",").map((name) => name.trim()).filter(Boolean);
  return names.length > 0 && names.every((name) => name.startsWith("type "));
}

const CLAUSE = String.raw`(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*\s*as\s+[\w$]+|[\w$]+)|\*`;
const FROM = new RegExp(String.raw`^[ \t]*(?:import|export)\s+(type\s+)?(${CLAUSE})\s*from\s*["']([^"']+)["']`, "gm");
const SIDE_EFFECT = /^[ \t]*import\s*["']([^"']+)["']/gm;
const DYNAMIC = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

type Imports = { values: string[]; types: string[] };

const parsed = new Map<string, Imports>();

function importsOf(file: string): Imports {
  const known = parsed.get(file);
  if (known) return known;
  const text = /\.(ts|tsx|js|mjs)$/.test(file) ? readFileSync(file, "utf8") : "";
  const values: string[] = [];
  const types: string[] = [];
  for (const [, typeKeyword, clause, spec] of text.matchAll(FROM)) {
    (typeKeyword || allTypes(clause.trim()) ? types : values).push(spec);
  }
  for (const [, spec] of text.matchAll(SIDE_EFFECT)) values.push(spec);
  for (const [, spec] of text.matchAll(DYNAMIC)) values.push(spec);
  const found = { values, types };
  parsed.set(file, found);
  return found;
}

function directive(file: string): string | null {
  if (!/\.(ts|tsx)$/.test(file)) return null;
  const head = readFileSync(file, "utf8")
    .replace(/^(\s|\/\/.*|\/\*[\s\S]*?\*\/)*/, "")
    .slice(0, 20);
  return head.match(/^["'](use client|use server)["']/)?.[1] ?? null;
}

const isClient = (file: string) => directive(file) === "use client";

/**
 * Every module of the repo reachable from `entry` through value imports. A
 * «use server» module (a Server Action, e.g. app/en-vivo/actions.ts) is a
 * stop: a client that imports it gets a reference to call, not its code, so
 * what the action imports never reaches the browser.
 */
function closure(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file !== entry && directive(file) === "use server") continue;
    for (const spec of importsOf(file).values) {
      const target = resolveImport(file, spec);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  return seen;
}

/**
 * What a server entry ships to the browser: walking its value imports, each
 * «use client» module met is a client boundary and its WHOLE closure is client
 * JS. Server modules are only walked through to find those boundaries.
 */
function clientJsOf(entry: string): Set<string> {
  const shipped = new Set<string>();
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (isClient(file)) {
      for (const one of closure(file)) shipped.add(one);
      continue;
    }
    for (const spec of importsOf(file).values) {
      const target = resolveImport(file, spec);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  return shipped;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

const LIVE_EVENT = join(SRC, "lib/live-event.ts");
const LAYOUT = join(SRC, "app/layout.tsx");

// The /en-vivo server chain: server-only, imported by no client.
const SERVER_ONLY = [
  "lib/live-view.ts",
  "lib/live-extras.ts",
  "lib/replay-velada.ts",
  "lib/live-snapshot.ts",
];
const isServerOnly = (file: string) =>
  SERVER_ONLY.includes(rel(file)) || rel(file).startsWith("lib/__fixtures__/");

describe("presupuesto: lib/live-event.ts imports nothing new", () => {
  it("its value imports are exactly event-time and live-status (the rest, `import type`)", () => {
    const { values, types } = importsOf(LIVE_EVENT);
    expect([...values].sort()).toEqual(["@/lib/event-time", "@/lib/live-status"]);
    expect([...types].sort()).toEqual(["@/lib/fight-timeline", "@/lib/live-stats"]);
  });

  it("lib/live-event.ts no importa live-view* (ni como tipo)", () => {
    const { values, types } = importsOf(LIVE_EVENT);
    expect([...values, ...types].filter((spec) => /live-view|live-extras|replay-velada/.test(spec))).toEqual([]);
  });

  it("its whole value closure stays out of format.ts, brand-mark.ts and the /en-vivo server chain", () => {
    const reached = [...closure(LIVE_EVENT)].map(rel);
    expect(reached.filter((file) => /^lib\/(format|brand-mark)\.ts$/.test(file))).toEqual([]);
    expect([...closure(LIVE_EVENT)].filter(isServerOnly).map(rel)).toEqual([]);
  });
});

describe("presupuesto: what the layout ships to the browser", () => {
  const shipped = clientJsOf(LAYOUT);

  it("the header's chip is in it (the walk reaches lib/live-event.ts through SiteHeader)", () => {
    // A positive control: if the walk broke, every «not in it» below would pass by itself.
    expect([...shipped].map(rel)).toContain("lib/live-event.ts");
    expect([...shipped].map(rel)).toContain("components/live/live-nav-chip.tsx");
  });

  it("nada del layout arrastra lib/format.ts ni lib/brand-mark.ts", () => {
    expect([...shipped].map(rel).filter((file) => /^lib\/(format|brand-mark)\.ts$/.test(file))).toEqual([]);
  });

  it("nor the /en-vivo server chain", () => {
    expect([...shipped].filter(isServerOnly).map(rel)).toEqual([]);
  });
});

describe("presupuesto: no client component reaches the /en-vivo server chain", () => {
  const clients = sourceFiles(SRC).filter(isClient);

  it("there are client components to check", () => {
    expect(clients.length).toBeGreaterThan(30);
  });

  it("ningún «use client» llega a live-view, live-extras, replay-velada, live-snapshot ni __fixtures__", () => {
    const leaks: string[] = [];
    for (const client of clients) {
      for (const file of closure(client)) {
        if (isServerOnly(file)) leaks.push(`${rel(client)} → ${rel(file)}`);
      }
    }
    expect(leaks).toEqual([]);
  });
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { VsGlove } from "@/components/vs-glove";

// 🪤 CSP (1-dic-2026, integración D1): Next 16.2 writes the <script> tags of a
// loading.tsx WITHOUT the nonce (server/app-render/create-component-styles-
// and-scripts.js, unlike the layout's and the page's, get-layer-assets.js).
// Any client chunk a loading.tsx needs that the root layout does not already
// load goes out as `<script src async>` with no nonce, and `script-src 'nonce-…'
// 'strict-dynamic'` blocks it (e2e/seo.spec.ts, «ni una violación de CSP»).
// It stayed hidden while the footer used next/image (its chunk came with the
// root layout). u-c7 drew the footer logo inline, and /fights/<id>'s skeleton,
// through VsGlove → next/image, started asking for 0jbyd6i7518-9.js by itself.
// VsGlove is now a plain <img>: images are `unoptimized` (next.config.ts), so
// next/image only added client JS around the same tag.

describe("VsGlove", () => {
  it("is a plain <img>, not next/image: no client JavaScript", () => {
    const el = VsGlove({});
    expect(isValidElement(el)).toBe(true);
    expect(el.type).toBe("img");
  });

  it("paints the same image next/image painted: size, lazy, async decoding", () => {
    const html = renderToStaticMarkup(createElement(VsGlove, { size: 40, className: "mx-auto" }));
    expect(html).toContain('src="/brand/glove-hex.webp"');
    expect(html).toContain('alt="VS"');
    expect(html).toContain('width="40"');
    expect(html).toContain('height="40"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toMatch(/class="drop-shadow-md mx-auto"/);
  });

  it("is 48 px by default", () => {
    const html = renderToStaticMarkup(createElement(VsGlove));
    expect(html).toContain('width="48"');
    expect(html).toContain('height="48"');
  });
});

// The guard for the trap above: no loading.tsx reaches next/image, directly
// or through what it imports (src/ modules only; packages are leaves).
const SRC = resolve(process.cwd(), "src");

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (base === null) return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) {
    if (/\.(tsx?)$/.test(candidate) && existsSync(candidate)) return candidate;
  }
  return null;
}

/** Every bare package a file reaches through its src/ imports (type-only imports skipped). */
function packagesReached(entry: string): Set<string> {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const pending = [entry];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const m of source.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)) {
      if (m[1]) continue;
      const spec = m[2];
      if (spec.endsWith(".css")) continue;
      const local = resolveImport(file, spec);
      if (local) pending.push(local);
      else if (!spec.startsWith(".") && !spec.startsWith("@/")) packages.add(spec);
    }
  }
  return packages;
}

function loadingFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? loadingFiles(join(dir, d.name)) : d.name === "loading.tsx" ? [join(dir, d.name)] : [],
  );
}

describe("loading.tsx and the CSP nonce", () => {
  const files = loadingFiles(join(SRC, "app"));

  it("finds the skeletons (the guard is not looking at an empty list)", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(files.some((f) => f.replaceAll("\\", "/").endsWith("app/fights/[id]/loading.tsx"))).toBe(true);
  });

  it("no skeleton reaches next/image, whose chunk would go out without the nonce", () => {
    const offenders = files
      .filter((f) => packagesReached(f).has("next/image"))
      .map((f) => f.slice(SRC.length + 1).replaceAll("\\", "/"));
    expect(offenders).toEqual([]);
  });
});

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { expect, test } from "@playwright/test";

// ── presupuesto-layout: the root layout's JavaScript does not grow ──
//
// Plan goal 5 (s22, plans/2026-11-28-remodelacion-retransmision.md): «0 KB of new
// JS in the root layout». Every page downloads the root layout's client chunks
// (entryJSFiles['[project]/src/app/layout'] of the build's client reference
// manifest). The BUDGET is main at db87e9d, built locally on 30-nov-2026: 4
// chunks, 135,077 bytes raw / 40,256 gzip (-9). The remodelled header and footer
// had taken it to 145,421 / 44,811 (+10.1 KB / +4.4 KB): the logo's outlines and
// the footer's «Volvemos…». Now the header's SVGs are rendered by the server, the
// footer's words are an island that loads when the footer gets near, and Vercel
// Analytics mounts after hydration (30-nov: 132,968 / 39,466).
//
// It reads the build that the e2e server is running (.next of this folder): with
// PLAYWRIGHT_BASE_URL (a remote server) there is no build to read, and it skips.

const BUDGET_RAW = 135_077;
const BUDGET_GZIP = 40_256;
const NEXT_DIR = path.join(process.cwd(), ".next");

function findManifest(dir: string): string | null {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findManifest(full);
      if (found) return found;
    } else if (entry.name === "page_client-reference-manifest.js") {
      return full;
    }
  }
  return null;
}

function layoutChunks(): string[] {
  const manifest = findManifest(path.join(NEXT_DIR, "server", "app"));
  if (!manifest) throw new Error("No encuentro ningún page_client-reference-manifest.js en .next");
  const sandbox: { __RSC_MANIFEST?: Record<string, { entryJSFiles: Record<string, string[]> }> } = {};
  new Function("globalThis", "self", readFileSync(manifest, "utf8"))(sandbox, sandbox);
  const first = Object.values(sandbox.__RSC_MANIFEST ?? {})[0];
  const files = first?.entryJSFiles["[project]/src/app/layout"];
  if (!files?.length) throw new Error("El manifiesto no trae los chunks del layout raíz");
  return files;
}

test.describe("presupuesto del JS del layout raíz", () => {
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) || !existsSync(path.join(NEXT_DIR, "BUILD_ID")),
    "Solo contra un build local (lee .next del disco)",
  );

  test("los chunks del layout raíz no pesan más que en main (db87e9d)", () => {
    const chunks = layoutChunks().map((file) => readFileSync(path.join(NEXT_DIR, file)));
    const raw = chunks.reduce((sum, b) => sum + b.length, 0);
    const gzip = chunks.reduce((sum, b) => sum + gzipSync(b, { level: 9 }).length, 0);
    expect(raw, `bruto: ${raw} B (presupuesto ${BUDGET_RAW})`).toBeLessThanOrEqual(BUDGET_RAW);
    expect(gzip, `gzip: ${gzip} B (presupuesto ${BUDGET_GZIP})`).toBeLessThanOrEqual(BUDGET_GZIP);
  });

  test("ni los trazos del logo ni el «Volvemos…» del pie viajan en el layout raíz", () => {
    const code = layoutChunks()
      .map((file) => readFileSync(path.join(NEXT_DIR, file), "utf8"))
      .join("\n");
    // The footer's copy (footer-show.tsx) and the logo's class (brand-logo.tsx).
    expect(code).not.toContain("Estamos en directo desde");
    expect(code).not.toContain("Aún no hay velada anunciada");
    expect(code).not.toContain("logo-ac");
  });
});

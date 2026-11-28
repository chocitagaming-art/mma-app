#!/usr/bin/env node
// Compares two Playwright JSON reports test by test (not just the totals).
//
// Why: the megatest gate is green as long as nothing fails, so a test that stops
// finding its selector and turns "skipped" lowers the count and nobody notices.
// The remodel (s22) rewrites many specs, so every batch compares its list with
// the baseline taken before touching anything.
//
// Usage: node scripts/comparar-tests.mjs <baseline.json> <new.json>
// Exit code 1 if any test disappeared, newly failed or went from passed to skipped.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const STATUS = { expected: "passed", unexpected: "failed", skipped: "skipped", flaky: "flaky" };

/** @returns {Map<string, string>} "project › file › suite › title" → passed|failed|skipped|flaky */
export function extractList(report) {
  const list = new Map();
  const walk = (suite, path) => {
    const here = suite.title && !suite.title.endsWith(suite.file ?? "\0") ? [...path, suite.title] : path;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const key = [test.projectName, spec.file, ...here, spec.title].join(" › ");
        list.set(key, STATUS[test.status] ?? test.status);
      }
    }
    for (const child of suite.suites ?? []) walk(child, here);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return list;
}

export function compareLists(base, now) {
  const diff = { desaparecidos: [], nuevos: [], aSaltado: [], aFallo: [], otros: [] };
  for (const [key, before] of base) {
    if (!now.has(key)) {
      diff.desaparecidos.push(key);
      continue;
    }
    const after = now.get(key);
    if (after === before) continue;
    const line = `${key} (${before} → ${after})`;
    if (after === "skipped") diff.aSaltado.push(line);
    else if (after === "failed") diff.aFallo.push(line);
    else diff.otros.push(line);
  }
  for (const key of now.keys()) if (!base.has(key)) diff.nuevos.push(key);
  return diff;
}

function main([basePath, nowPath]) {
  if (!basePath || !nowPath) {
    console.error("Uso: node scripts/comparar-tests.mjs <linea-base.json> <nuevo.json>");
    return 2;
  }
  const read = (p) => extractList(JSON.parse(readFileSync(p, "utf8")));
  const base = read(basePath);
  const now = read(nowPath);
  const diff = compareLists(base, now);
  const count = (m, s) => [...m.values()].filter((v) => v === s).length;
  console.log(`Línea base: ${base.size} tests (${count(base, "passed")} pasan, ${count(base, "skipped")} saltados)`);
  console.log(`Ahora:      ${now.size} tests (${count(now, "passed")} pasan, ${count(now, "skipped")} saltados)`);
  const sections = [
    ["DESAPARECIDOS", diff.desaparecidos],
    ["PASABAN Y AHORA SE SALTAN", diff.aSaltado],
    ["AHORA FALLAN", diff.aFallo],
    ["OTROS CAMBIOS", diff.otros],
    ["NUEVOS", diff.nuevos],
  ];
  let changes = 0;
  for (const [title, items] of sections) {
    if (!items.length) continue;
    changes += items.length;
    console.log(`\n${title} (${items.length}):`);
    for (const item of items) console.log(`  - ${item}`);
  }
  if (!changes) console.log("\n0 cambios.");
  const bad = diff.desaparecidos.length + diff.aSaltado.length + diff.aFallo.length;
  if (bad) console.log(`\n✗ ${bad} cambios que hay que explicar en el commit.`);
  return bad ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}

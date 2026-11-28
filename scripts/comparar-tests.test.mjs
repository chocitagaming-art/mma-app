import { describe, expect, it } from "vitest";
import { compareLists, extractList } from "./comparar-tests.mjs";

// A tiny Playwright JSON report: nested suites, specs and one test per project.
function report(specs) {
  return {
    suites: [
      {
        title: "e2e/portada.spec.ts",
        file: "portada.spec.ts",
        specs: [],
        suites: [
          {
            title: "Portada",
            file: "portada.spec.ts",
            specs: specs.map(([title, project, status]) => ({
              title,
              file: "portada.spec.ts",
              tests: [{ projectName: project, status }],
            })),
            suites: [],
          },
        ],
      },
    ],
  };
}

describe("extractList", () => {
  it("names every test by project, file and title path, with its status", () => {
    const list = extractList(
      report([
        ["hero carga", "mobile-dark", "expected"],
        ["cartelera", "desktop-light", "skipped"],
      ]),
    );
    expect(list).toEqual(
      new Map([
        ["mobile-dark › portada.spec.ts › Portada › hero carga", "passed"],
        ["desktop-light › portada.spec.ts › Portada › cartelera", "skipped"],
      ]),
    );
  });

  it("maps unexpected to failed and flaky to flaky", () => {
    const list = extractList(
      report([
        ["a", "p", "unexpected"],
        ["b", "p", "flaky"],
      ]),
    );
    expect([...list.values()]).toEqual(["failed", "flaky"]);
  });
});

describe("compareLists", () => {
  const base = new Map([
    ["p › f › a", "passed"],
    ["p › f › b", "passed"],
    ["p › f › c", "skipped"],
  ]);

  it("same list twice → 0 changes", () => {
    const diff = compareLists(base, new Map(base));
    expect(diff).toEqual({ desaparecidos: [], nuevos: [], aSaltado: [], aFallo: [], otros: [] });
  });

  it("a removed test is reported as desaparecido", () => {
    const now = new Map(base);
    now.delete("p › f › b");
    expect(compareLists(base, now).desaparecidos).toEqual(["p › f › b"]);
  });

  it("a passing test that is now skipped is reported in aSaltado (the silent trap)", () => {
    const now = new Map(base);
    now.set("p › f › a", "skipped");
    expect(compareLists(base, now).aSaltado).toEqual(["p › f › a (passed → skipped)"]);
  });

  it("a new test and a new failure are both reported", () => {
    const now = new Map(base);
    now.set("p › f › d", "passed");
    now.set("p › f › b", "failed");
    const diff = compareLists(base, now);
    expect(diff.nuevos).toEqual(["p › f › d"]);
    expect(diff.aFallo).toEqual(["p › f › b (passed → failed)"]);
  });
});

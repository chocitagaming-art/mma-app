import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../", import.meta.url));
const FONTS_TS = readFileSync(join(SRC, "app/fonts.ts"), "utf8");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("the fonts are in the repo [n-23]", () => {
  it("no file imports next/font/google: a build never waits for Google", () => {
    expect(sources(SRC).filter((f) => /from "next\/font\/google"/.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("every file it names is there, is a woff2, and none is left over", () => {
    const named = [...new Set([...FONTS_TS.matchAll(/path: "\.\/(fonts\/[^"]+)"/g)].map((m) => m[1]))].sort();
    expect(named.length).toBe(27);
    for (const f of named) {
      expect(existsSync(join(SRC, "app", f)), f).toBe(true);
      expect(readFileSync(join(SRC, "app", f)).subarray(0, 4).toString("latin1"), f).toBe("wOF2");
    }
    const onDisk = readdirSync(join(SRC, "app/fonts")).filter((f) => f.endsWith(".woff2")).map((f) => `fonts/${f}`).sort();
    expect(onDisk).toEqual(named);
  });
});

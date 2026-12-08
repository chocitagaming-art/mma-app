import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The service worker precaches /offline once, at install, and the browser only
// reinstalls the worker when sw.js changes by at least one byte. So a change to
// the /offline document (its <html> shell in the root layout, or its page) is
// NEVER seen by users who already have the worker until SW_VERSION goes up:
// they keep getting the old copy. That already happened with d-9 (todo negro):
// the cached /offline carried next-themes and painted the light theme.
//
// This pins the sources that shape that document together with the version.
// If it fails: bump SW_VERSION in public/sw.js (with its comment) and then
// update PIN below with the new version and the hash the failure prints.
const PIN = {
  version: "v5",
  hash: "a583982927a9dc5d",
};

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OFFLINE_SOURCES = ["src/app/layout.tsx", "src/app/offline/page.tsx"];

const read = (p: string) => readFileSync(ROOT + p, "utf8").replace(/\r\n/g, "\n");
const swVersion = () => read("public/sw.js").match(/const SW_VERSION = "([^"]+)"/)?.[1];
const offlineHash = () => {
  const h = createHash("sha256");
  for (const p of OFFLINE_SOURCES) h.update(`${p}\n${read(p)}\n`);
  return h.digest("hex").slice(0, 16);
};

describe("service worker version vs the cached /offline document", () => {
  it("SW_VERSION is the pinned one", () => {
    expect(swVersion()).toBe(PIN.version);
  });

  it("the /offline sources have not changed since SW_VERSION was last bumped", () => {
    expect(
      offlineHash(),
      "layout.tsx or offline/page.tsx changed: bump SW_VERSION in public/sw.js and update PIN in this file",
    ).toBe(PIN.hash);
  });
});

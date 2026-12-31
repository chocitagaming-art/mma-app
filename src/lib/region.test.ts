import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

// [seg-5] Until 31-dic-2026 the web ran in Washington (iad1, Vercel's default)
// and the base lives in Frankfurt (eu-central-1): every query crossed the
// Atlantic. Without this file Vercel goes back to iad1 and nothing says so.
it("🔴 la web corre en Frankfurt, junto a la base", () => {
  const file = fileURLToPath(new URL("../../vercel.json", import.meta.url));
  expect(JSON.parse(readFileSync(file, "utf8")).regions).toEqual(["fra1"]);
});

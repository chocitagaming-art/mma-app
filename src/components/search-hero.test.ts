import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

// The home search box rendered for real, with the router and the favourites
// store as stubs (no DOM here: environment "node"). The e2e drive it.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/favorites/use-favorites", () => ({
  useFavorites: () => ({ isFavorite: () => false }),
}));

const { SearchHero } = await import("@/components/search-hero");

const html = () => renderToStaticMarkup(createElement(SearchHero));

const inputClass = () => {
  const input = html().match(/<input[^>]*role="combobox"[^>]*>/);
  expect(input, "the combobox input is rendered").not.toBeNull();
  const cls = input![0].match(/class="([^"]*)"/);
  return cls ? cls[1] : "";
};

describe("SearchHero", () => {
  // r-4 (30-nov-2026): «Explorar plantilla» is gone. On the iPhone it fell
  // under the field and came BEFORE the red «Predecir …» (final/v2/portada.html
  // §1 has only the field). Enter still submits the form to /fighters by
  // implicit submission (one text field): e2e/portada-hero.spec.ts.
  it("r-4: no «Explorar plantilla» and no submit button, the combobox stays", () => {
    const out = html();
    expect(out).not.toContain("Explorar plantilla");
    expect(out).not.toMatch(/<button[^>]*type="submit"/);
    expect(out).toContain('role="combobox"');
    expect(out).toMatch(/<form[^>]*>/);
  });

  // r-10 (30-nov-2026): the field was shadcn's generic look. On the always-dark
  // hero `dark:bg-input/30` survived twMerge (another variant than bg-card), so
  // the box was 30 % #2a2a2e over the cage photo and its placeholder gave
  // 1.39-2.24:1. Now it is the on-air field of the system (--air-field, the
  // mockup's .search__box) with an --air-ink-3 placeholder (5.34:1 worst case).
  it("r-10: the field uses the on-air tokens, not the shadcn defaults", () => {
    const cls = inputClass();
    expect(cls).toContain("dark:bg-[var(--air-field)]");
    expect(cls).toContain("bg-[var(--air-field)]");
    expect(cls).toContain("placeholder:text-[var(--air-ink-3)]");
    expect(cls).toContain("border-[var(--air-ink-3)]");
    expect(cls).not.toContain("dark:bg-input/30");
    expect(cls).not.toContain("bg-card");
    expect(cls).not.toContain("placeholder:text-muted-foreground");
  });

  // glob-3 (14-dic-2026): the suggestions' names were 14 px with negative tracking, letters touching.
  it("glob-3: no text of the search box is squeezed (tracking-tight)", () => {
    const source = readFileSync(new URL("./search-hero.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/tracking-tight/);
    const names = [...source.matchAll(/className="([^"]*font-cond[^"]*|[^"]*tracking-\[0\.01em\][^"]*)"/g)].map((m) => m[1]);
    expect(names.length, "the fighter's and the event's name").toBeGreaterThanOrEqual(2);
    for (const cls of names) expect(cls).toMatch(/\btext-base\b/);
  });

  it("the field has square corners, like the rest of the site (13-dic)", () => {
    const cls = inputClass().split(/\s+/);
    expect(cls).toContain("rounded-none");
    expect(cls.filter((c) => /^rounded(?!-none)/.test(c))).toEqual([]);
  });

  it("r-4: the iPhone keyboard shows «Buscar», now that there is no button", () => {
    expect(html()).toMatch(/<input[^>]*enterKeyHint="search"/i);
  });
});

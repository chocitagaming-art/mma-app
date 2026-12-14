import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/queries/events", () => ({ getNextEventHero: vi.fn() }));
vi.mock("@/lib/queries/fighters", () => ({ getHomeStats: vi.fn() }));

import { LinksWithFigures } from "@/components/not-found-links";
import { notFoundShortcuts, PLAIN_SHORTCUTS } from "@/lib/not-found-shortcuts";
import { getNextEventHero } from "@/lib/queries/events";
import { getHomeStats } from "@/lib/queries/fighters";

// glob-13 (14-dic-2026): the 404's four links carry the site's real figures and
// the next velada (final/errores.html), and no database failure can reach it.

const NEXT = {
  id: 1105,
  name: "UFC Fight Night: Adesanya vs. Magomedov",
  eventDate: "2026-12-05",
  startTime: "2026-12-05T18:00:00Z",
  prelimsTime: "2026-12-05T15:00:00Z",
  earlyPrelimsTime: null,
};

describe("notFoundShortcuts", () => {
  it("with data: the counts and the next velada, linked to its page", () => {
    expect(notFoundShortcuts({ fighters: 2904, events: 806 }, NEXT)).toEqual([
      { href: "/fighters", title: "Luchadores", sub: "2.904 fichas con su récord" },
      { href: "/eventos", title: "Eventos", sub: "806 veladas con su cartelera" },
      { href: "/eventos/1105", title: "Próxima velada", sub: "Adesanya vs. Magomedov · sáb 5 dic" },
      { href: "/clasificacion", title: "Clasificación", sub: "Rankings por división y libra por libra" },
    ]);
  });

  it("without data: the sentences it always had, and /ufc-hoy instead of a velada", () => {
    expect(notFoundShortcuts(null, null)).toEqual(PLAIN_SHORTCUTS);
    expect(notFoundShortcuts({ fighters: 0, events: 0 }, null)).toEqual(PLAIN_SHORTCUTS);
  });
});

describe("the links of the 404 never fail with the database", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const draw = async () => {
    const pending = LinksWithFigures();
    await vi.advanceTimersByTimeAsync(5_000);
    return renderToStaticMarkup(await pending);
  };

  it("one read fails, the other answers: each piece on its own", async () => {
    vi.mocked(getHomeStats).mockRejectedValue(new Error("db down"));
    vi.mocked(getNextEventHero).mockResolvedValue(NEXT as never);
    const html = await draw();
    expect(html).toContain("Todas las fichas con su récord");
    expect(html).toContain('href="/eventos/1105"');
  });

  it("a read that throws at once, and one that never answers → the plain sentences", async () => {
    vi.mocked(getHomeStats).mockImplementation(() => {
      throw new Error("DATABASE_URL is not configured.");
    });
    vi.mocked(getNextEventHero).mockReturnValue(new Promise(() => {}));
    const html = await draw();
    for (const { href, sub } of PLAIN_SHORTCUTS) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(sub);
    }
  });
});

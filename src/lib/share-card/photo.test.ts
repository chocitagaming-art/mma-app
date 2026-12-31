import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadFigure, photoCandidates, toFigure } from "@/lib/share-card/photo";

const OPTS = { corner: "red" as const, preference: "standing-first" as const, division: "Lightweight" };

/** A see-through picture with one flesh-coloured block in it. */
const picture = (width: number, height: number, block: { width: number; height: number; left: number; top: number }) =>
  sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      {
        input: { create: { width: block.width, height: block.height, channels: 4, background: { r: 200, g: 120, b: 90, alpha: 1 } } },
        left: block.left,
        top: block.top,
      },
    ])
    .png()
    .toBuffer();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("photoCandidates", () => {
  it("always ends in the silhouette, a woman's in a women's division", () => {
    const men = photoCandidates({ name: "Nobody Known" }, OPTS);
    expect(men).toHaveLength(1);
    expect(men[0]).toMatchObject({ silhouette: true, src: "/fighters/silhouette-body-male.webp" });
    expect(photoCandidates({ name: "Nobody Known" }, { ...OPTS, division: "Women's Flyweight" })[0].src).toContain("female");
  });

  it("a face with its own background is left out (Sakuraba looked like a sticker)", () => {
    expect(photoCandidates({ name: "Kazushi Sakuraba" }, OPTS).map((candidate) => candidate.silhouette)).toEqual([true]);
  });

  it("body first, then the face", () => {
    const kinds = photoCandidates(
      { name: "Nobody Known", fullBodyUrl: "https://ufc.com/body.png", headshotUrl: "https://a.espncdn.com/face.png" },
      { ...OPTS, corner: null },
    ).map((candidate) => candidate.kind);
    expect(kinds[0]).not.toBe("bust");
    expect(kinds).toContain("bust");
    expect(kinds.at(-1)).toBe("half");
  });
});

describe("toFigure", () => {
  const plain = { src: "x", kind: "full" as const, mirror: false };

  it("cuts the transparent margin, so the head is where the figure begins", async () => {
    const figure = await toFigure(await picture(400, 600, { width: 100, height: 300, left: 200, top: 250 }), plain, false);
    expect([figure.width, figure.height]).toEqual([100, 300]);
  });

  it("the loser comes out darker", async () => {
    const bytes = await picture(200, 200, { width: 100, height: 100, left: 50, top: 50 });
    const red = async (dark: boolean) => {
      const figure = await toFigure(bytes, plain, dark);
      return (await sharp(Buffer.from(figure.src.split(",")[1], "base64")).stats()).channels[0].mean;
    };
    expect(await red(true)).toBeLessThan((await red(false)) * 0.6);
  });
});

describe("loadFigure", () => {
  it("our server only asks the hosts of our photos", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    for (const headshotUrl of ["https://169.254.169.254/x.png", "http://ufc.com/x.png", "https://ufc.com.evil.test/x.png", "nonsense"]) {
      expect((await loadFigure({ name: "Nobody Known", headshotUrl }, OPTS))?.kind).toBe("half");
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("a redirect is followed only to another of our hosts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const photo = new Uint8Array(await picture(200, 200, { width: 100, height: 100, left: 50, top: 50 }));
    const asked: string[] = [];
    let target = "https://evil.test/x.png";
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push(url);
      // what the real fetch does on its own when nobody tells it not to
      if (init?.redirect !== "manual") asked.push(target);
      return url.startsWith("https://ufc.com/") ? new Response(null, { status: 301, headers: { location: target } }) : new Response(photo);
    });
    const load = () => loadFigure({ name: "Nobody Known", headshotUrl: "https://ufc.com/face.png" }, OPTS);

    expect((await load())?.kind).toBe("half");
    expect(asked.filter((url) => url.includes("evil.test"))).toEqual([]);

    target = "https://www.ufc.com/face.png";
    expect((await load())?.kind).toBe("bust");

    // round and round: it gives up
    target = "https://ufc.com/again.png";
    asked.length = 0;
    expect((await load())?.kind).toBe("half");
    expect(asked.length).toBeLessThanOrEqual(8);
  });

  it("a photo too heavy is dropped on the way, whatever its content-length says", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let sent = 0;
    vi.stubGlobal("fetch", async () => {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += 1;
          if (sent > 40) controller.close();
          else controller.enqueue(new Uint8Array(1_000_000));
        },
      });
      return new Response(body, { headers: { "content-length": "10" } });
    });
    // one candidate only: ESPN's address has no bigger version
    const figure = await loadFigure({ name: "Nobody Known", headshotUrl: "https://a.espncdn.com/face.png" }, OPTS);
    expect(figure?.kind).toBe("half");
    expect(sent, "it stops at 8 MB instead of reading the 40").toBeLessThan(25);
  });

  it("a photo that fails, or is no photo, ends in the silhouette; the bot gives its name and nothing else", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const headers: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      headers.push(init?.headers);
      return url.includes("body") ? new Response("no", { status: 403 }) : new Response("<html>not a picture</html>");
    });
    const figure = await loadFigure(
      { name: "Nobody Known", fullBodyUrl: "https://ufc.com/body.png", headshotUrl: "https://a.espncdn.com/face.png" },
      { ...OPTS, corner: null },
    );
    expect(figure?.kind).toBe("half");
    expect(headers.length).toBeGreaterThanOrEqual(2);
    for (const sent of headers) expect(sent).toEqual({ "User-Agent": "MMAStatusBot/1.0 (+https://mmastatus.app)" });
  });
});

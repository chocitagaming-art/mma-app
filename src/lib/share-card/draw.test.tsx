import type { ReactNode } from "react";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { cardResponse, EventCard, FightCard, figureBox, fitSize, platesOf, textWidth } from "@/lib/share-card/draw";
import type { Figure } from "@/lib/share-card/photo";
import type { FightCardText } from "@/lib/share-card/text";
import { config } from "@/proxy";

const RESULT: FightCardText = {
  state: "result",
  plate: { text: "KO, gana Vera", tone: "red" },
  sub: "Asalto 3, minuto 2:02",
  event: "UFC 331",
  names: { red: "Vera", blue: "Jourdain" },
  loser: "blue",
};

/** A fighter made of plain green, easy to find in the drawn card. */
async function greenFigure(): Promise<Figure> {
  const png = await sharp({ create: { width: 200, height: 700, channels: 3, background: { r: 0, g: 255, b: 0 } } }).png().toBuffer();
  return { src: `data:image/png;base64,${png.toString("base64")}`, width: 200, height: 700, kind: "full" };
}

async function hasGreen(jpeg: Buffer, left: number): Promise<boolean> {
  const { channels } = await sharp(await sharp(jpeg).extract({ left, top: 40, width: 60, height: 60 }).toBuffer()).stats();
  return channels[1].mean > 150 && channels[0].mean < 90;
}

describe("the picture", () => {
  it("1200 × 630 JPEG that WhatsApp accepts, with a fighter on EACH side", async () => {
    const figure = await greenFigure();
    const cards: ((assets: { cage: string; logo: string }) => ReactNode)[] = [
      (assets) => <FightCard {...assets} text={RESULT} red={figure} blue={figure} />,
      (assets) => (
        <EventCard
          {...assets}
          text={{ plate: { text: "Vera vs. Jourdain", tone: "red" }, line: "UFC 331", mainFightId: 1 }}
          red={figure}
          blue={figure}
        />
      ),
    ];
    for (const card of cards) {
      const jpeg = Buffer.from(await (await cardResponse(card)).arrayBuffer());
      const meta = await sharp(jpeg).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1200, 630]);
      expect(jpeg.length).toBeLessThan(300_000);
      expect(await hasGreen(jpeg, 140), "red corner").toBe(true);
      // 31-dic: placed with `right`, the blue corner was not in the card at all
      expect(await hasGreen(jpeg, 1000), "blue corner").toBe(true);
    }
  }, 30_000);
});

describe("what fits", () => {
  it("a long surname shrinks until it fits; a short one keeps its size", () => {
    expect(fitSize("VERA", 400, 101, "name")).toBe(101);
    const size = fitSize("MAGOMEDSHARIPOV-WATERSON", 400, 101, "name");
    expect(size).toBeLessThan(101);
    expect(textWidth("MAGOMEDSHARIPOV-WATERSON", size, "name")).toBeLessThanOrEqual(400);
  });

  it("the accents of our names have their width", () => {
    for (const char of "ÁÉÍÓÚÑÇŠŽĆČŁØÖÜÄ") expect(textWidth(char, 1, "name"), char).not.toBe(0.7);
  });

  it("when the method leaves no room, it goes down and the winner stays big", () => {
    expect(platesOf(RESULT)).toEqual({ plate: RESULT.plate, sub: RESULT.sub });
    expect(
      platesOf({ plate: { text: "Decisión, gana Waterson-Gomez", tone: "blue" }, sub: "Tras 3 asaltos", loser: "red" }),
    ).toEqual({ plate: { text: "Gana Waterson-Gomez", tone: "blue" }, sub: "Decisión, tras 3 asaltos" });
  });

  it("no head outside the card and nobody past the middle, whatever the photo's shape", () => {
    for (const kind of ["full", "half", "bust"] as const) {
      for (const ratio of [0.25, 0.6, 1, 1.8]) {
        const box = figureBox({ width: 1000 * ratio, height: 1000, kind }, false);
        expect(box.top).toBeGreaterThanOrEqual(38);
        expect(box.width).toBeLessThanOrEqual(470.01);
      }
    }
  });
});

describe("proxy", () => {
  it("the pictures skip it, their pages do not", () => {
    const entries = [config.matcher].flat(2) as (string | { source: string })[];
    const sources = entries.map((entry) => (typeof entry === "string" ? entry : entry.source));
    const passes = (path: string) => sources.some((source) => new RegExp(`^${source}$`).test(path));
    for (const page of ["/fights/14940", "/fighters/6493", "/eventos/1104"]) {
      expect(passes(page), page).toBe(true);
      expect(passes(`${page}/opengraph-image`), page).toBe(false);
    }
  });
});

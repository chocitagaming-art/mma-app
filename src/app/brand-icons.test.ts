import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import manifest from "./manifest";

// Logo «Piloto y placa» and icon «S» (remodelación s22, owner 28-nov). The icons
// are generated from src/lib/brand-mark.ts by scripts/generate-brand-icons.mjs;
// this pins what the browser and the phone get: the sizes the manifest and the
// app/ file conventions declare, that each file really has them, and that the
// pixels are the new mark (black square, red plate), not the old fist.

const ROOT = join(__dirname, "..", "..");
const fromPublic = (src: string) => join(ROOT, "public", src);
const fromApp = (file: string) => join(ROOT, "src", "app", file);

async function pixel(file: string, x: number, y: number) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] };
}

const isRed = (p: { r: number; g: number; b: number; a: number }) =>
  p.a === 255 && p.r > 200 && p.g < 60 && p.b < 60;
const isBlack = (p: { r: number; g: number; b: number; a: number }) =>
  p.a === 255 && p.r < 20 && p.g < 20 && p.b < 20;

describe("manifest icons (new mark, new files)", () => {
  const icons = manifest().icons ?? [];

  it("declares 192 and 512, plain and maskable, all in public/brand/v2/", () => {
    expect(icons).toEqual([
      { src: "/brand/v2/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/v2/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/v2/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/brand/v2/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });

  it.each(icons.map((icon) => [icon.src, icon.sizes] as const))(
    "%s exists with the size it declares (%s)",
    async (src, sizes) => {
      const file = fromPublic(src);
      expect(existsSync(file), `${src} missing`).toBe(true);
      const meta = await sharp(file).metadata();
      expect(`${meta.width}x${meta.height}`).toBe(sizes);
    },
  );

  it("the 512 icon is the «S» on the red plate over black, edge to edge", async () => {
    const file = fromPublic("/brand/v2/icon-512.png");
    expect(isBlack(await pixel(file, 4, 4)), "corner is not the plató black").toBe(true);
    // (13, 48) of the 64 box: inside the plate, left of the «S».
    expect(isRed(await pixel(file, 104, 384)), "no red plate where it should be").toBe(true);
  });

  it("the maskable 512 keeps the mark inside the safe zone (80 % around the centre)", async () => {
    const file = fromPublic("/brand/v2/icon-maskable-512.png");
    expect(isBlack(await pixel(file, 4, 4))).toBe(true);
    // The same plate point, scaled 0.8 around the centre: (16.8, 44.8) of 64.
    expect(isRed(await pixel(file, 134, 358))).toBe(true);
    // Where the full-size plate starts (top edge, x 18..54 at y 12) is black now.
    expect(isBlack(await pixel(file, 400, 100))).toBe(true);
  });
});

describe("app/ icon conventions", () => {
  it("icon.png is the 32 px favicon", async () => {
    const meta = await sharp(fromApp("icon.png")).metadata();
    expect([meta.width, meta.height]).toEqual([32, 32]);
    expect(isBlack(await pixel(fromApp("icon.png"), 0, 0))).toBe(true);
  });

  it("apple-icon.png is 180 px and opaque (iOS rounds the corners itself)", async () => {
    const meta = await sharp(fromApp("apple-icon.png")).metadata();
    expect([meta.width, meta.height]).toEqual([180, 180]);
    expect(isBlack(await pixel(fromApp("apple-icon.png"), 2, 2))).toBe(true);
  });

  it("favicon.ico carries a 16 and a 32 px image", () => {
    const ico = readFileSync(fromApp("favicon.ico"));
    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // type: icon
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b);
    expect(sizes).toEqual([16, 32]);
  });

  it("opengraph-image.png is 1200 × 630 with the new wordmark on black", async () => {
    const file = fromApp("opengraph-image.png");
    const meta = await sharp(file).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    expect(isBlack(await pixel(file, 10, 10))).toBe(true);
    // The pilot light: centre of the dot (30, 55 of the 520 × 110 mark, scaled to 880 wide from x 160).
    expect(isRed(await pixel(file, 211, 285))).toBe(true);
  });
});

describe("the old brand files stay (owner, 28-nov)", () => {
  it.each([
    "badge-circular.png",
    "horizontal.png",
    "mark-hex.png",
    "square.png",
    "strike-silhouette-mask.png",
  ])("public/brand/%s is still there", (file) => {
    expect(existsSync(fromPublic(`/brand/${file}`))).toBe(true);
  });
});

// [crece-2] The share cards, 1200 × 630: mock-up A «La jaula». Drawn by satori
// (next/og), which only knows flex, absolute boxes and a few CSS properties, and
// sent as a JPEG: WhatsApp drops a preview picture of more than ~600 KB, and the
// PNG with the cage weighs more than that.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { CSSProperties, ReactNode } from "react";
import sharp from "sharp";

import widths from "@/lib/share-card/assets/widths.json";
import type { Figure } from "@/lib/share-card/photo";
import type { EventCardText, FightCardText, FighterCardText, Plate, PlateTone } from "@/lib/share-card/text";

export const CARD_SIZE = { width: 1200, height: 630 };
const { width: W, height: H } = CARD_SIZE;
const INK = "#f5f3ef";
const INK_2 = "#c2beb7";
const BG = "#08080a";
const TONES: Record<PlateTone, { back: string; ink: string }> = {
  red: { back: "#d20a0a", ink: "#ffffff" },
  blue: { back: "#0a5fc2", ink: "#ffffff" },
  white: { back: INK, ink: BG },
};
/** Air between the edge and a name. */
const EDGE = 48;
const LOGO = { width: 236, height: 50 };

type Cut = keyof typeof widths;

/** Width of a line, from the font's own advances (satori cannot measure). */
export function textWidth(text: string, size: number, cut: Cut): number {
  const table = widths[cut] as Record<string, number>;
  let sum = 0;
  for (const char of text) sum += table[char] ?? 0.7;
  return sum * size;
}

/** The mock-up's size, or the biggest that fits: a long surname shrinks, it is never cut. */
export function fitSize(text: string, max: number, size: number, cut: Cut): number {
  const natural = textWidth(text, size, cut);
  return natural <= max ? size : Math.floor((size * max * 10) / natural) / 10;
}

const upper = (text: string) => text.toLocaleUpperCase("es");

// ---------------------------------------------------------------- the pieces

function Line({ children, style }: { children: ReactNode; style: CSSProperties }) {
  return <div style={{ position: "absolute", display: "flex", whiteSpace: "nowrap", lineHeight: 1, ...style }}>{children}</div>;
}

/** Centred on the card, at a height. */
function Centre({ children, style }: { children: ReactNode; style: CSSProperties }) {
  return <div style={{ position: "absolute", left: 0, width: W, display: "flex", justifyContent: "center", ...style }}>{children}</div>;
}

const PLATE_PAD = 1.08; // em, left and right together

function PlateBox({ plate, size, max, cut = "name" }: { plate: Plate; size: number; max: number; cut?: Cut }) {
  const text = cut === "name" ? upper(plate.text) : plate.text;
  const fit = fitSize(text, max - size * PLATE_PAD, size, cut);
  const width = textWidth(text, fit, cut) + fit * PLATE_PAD;
  const height = fit * (cut === "name" ? 1.12 : 1.42);
  const tone = TONES[plate.tone];
  const slant = fit * 0.4;
  return (
    <div style={{ position: "relative", display: "flex", width, height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={`M0 0H${width}L${width - slant} ${height}H0Z`} fill={tone.back} />
      </svg>
      <div
        style={{
          position: "absolute", left: fit * 0.44, top: 0, height, display: "flex", alignItems: "center",
          fontFamily: cut, fontSize: fit, lineHeight: 1, color: tone.ink, whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </div>
  );
}

function Name({ text, side, max, dim }: { text: string; side: "left" | "right"; max: number; dim: boolean }) {
  const value = upper(text);
  const size = fitSize(value, max, 101, "name");
  return (
    <Line
      style={{
        [side]: EDGE, bottom: 38, fontFamily: "name", fontSize: size,
        color: dim ? "#a29fa7" : INK, textShadow: "0 5px 18px #000",
      }}
    >
      {value}
    </Line>
  );
}

const Logo = ({ src }: { src: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" width={LOGO.width} height={LOGO.height} />
);

/**
 * Where a figure goes. The head is always inside, `top` px from the edge: full
 * and half bodies hang from it (the feet or the thighs may go under the names);
 * a bust is wider, so it is measured by its width.
 */
export function figureBox(figure: Pick<Figure, "width" | "height" | "kind">, wide: boolean): { width: number; height: number; top: number } {
  const ratio = figure.width / figure.height;
  const top = figure.kind === "bust" ? 96 : 38;
  let height = figure.kind === "full" ? H - top : figure.kind === "half" ? 731 : 430;
  // on two-fighter cards nobody passes the middle
  const maxWidth = wide ? 620 : 470;
  if (height * ratio > maxWidth) height = maxWidth / ratio;
  return { width: height * ratio, height, top };
}

function FigureImage({ figure, side, wide = false }: { figure: Figure | null; side: "left" | "right"; wide?: boolean }) {
  if (!figure) return null;
  const box = figureBox(figure, wide);
  // the axis of the figure: a third of the way in, whatever its width
  const centre = wide ? 330 : figure.kind === "full" ? 170 : 215;
  const offset = Math.round(centre - box.width / 2);
  const left = side === "left" ? offset : W - offset - Math.round(box.width);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={figure.src}
      alt=""
      width={Math.round(box.width)}
      height={Math.round(box.height)}
      style={{ position: "absolute", left, top: box.top }}
    />
  );
}

function Stage({ cage, figures, children }: { cage: string; figures: ReactNode; children: ReactNode }) {
  return (
    <div style={{ position: "relative", display: "flex", width: W, height: H, overflow: "hidden", background: BG, color: INK }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cage} alt="" width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }} />
      {figures}
      <div
        style={{
          position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex",
          backgroundImage: "linear-gradient(to bottom, rgba(8,8,10,0) 30%, rgba(8,8,10,.82) 72%, rgb(8,8,10) 100%)",
        }}
      />
      {children}
    </div>
  );
}

// ----------------------------------------------------------------- the cards

type Assets = { cage: string; logo: string };

/** Room for the middle plate between the two heads: a whole body leaves more than a big face. */
const MIDDLE = 640;
const MIDDLE_FACES = 580;
/** Under this the plate stops being the first thing one reads, in a chat's small picture. */
const PLATE_MIN = 76;

/**
 * «KO, gana Vera» in the plate; when the method makes it too small («Decisión,
 * gana Waterson-Gomez»), the method goes down to the line under it.
 */
export function platesOf(text: Pick<FightCardText, "plate" | "sub" | "loser">, max = MIDDLE): { plate: Plate; sub: string | null } {
  const split = /^(.+), gana (.+)$/.exec(text.plate.text);
  if (text.loser == null || !split) return { plate: text.plate, sub: text.sub };
  const room = max - 113 * PLATE_PAD;
  if (fitSize(upper(text.plate.text), room, 113, "name") >= PLATE_MIN) return { plate: text.plate, sub: text.sub };
  const [, how, who] = split;
  const when = text.sub ? `, ${text.sub.charAt(0).toLowerCase()}${text.sub.slice(1)}` : "";
  return { plate: { text: `Gana ${who}`, tone: text.plate.tone }, sub: `${how}${when}` };
}

export function FightCard({ text, red, blue, cage, logo }: Assets & { text: FightCardText; red: Figure | null; blue: Figure | null }) {
  const result = text.state === "result";
  const eventSize = 28;
  // on a result the logo and the card's name stand between the two surnames
  const middle = result ? Math.max(LOGO.width, text.event ? textWidth(text.event, eventSize, "text") : 0) / 2 + 24 : 14;
  const max = W / 2 - EDGE - middle;
  const space = [red, blue].some((figure) => figure && figure.kind !== "full") ? MIDDLE_FACES : MIDDLE;
  const { plate, sub } = platesOf(text, space);
  return (
    <Stage
      cage={cage}
      figures={
        <>
          <FigureImage figure={red} side="left" />
          <FigureImage figure={blue} side="right" />
        </>
      }
    >
      {result ? null : <Centre style={{ top: 32 }}><Logo src={logo} /></Centre>}
      <Centre style={{ top: result ? 118 : 130, flexDirection: "column", alignItems: "center" }}>
        <PlateBox plate={plate} size={result ? 113 : 60} max={space} />
        {sub ? (
          <div style={{ display: "flex", marginTop: result ? 14 : 18 }}>
            {result ? (
              <PlateBox plate={{ text: sub, tone: "white" }} size={33} max={space} cut="text" />
            ) : (
              <div style={{ display: "flex", fontFamily: "text", fontSize: fitSize(sub, space, 30, "text"), lineHeight: 1, textShadow: "0 2px 12px #000", whiteSpace: "nowrap" }}>
                {sub}
              </div>
            )}
          </div>
        ) : null}
      </Centre>
      <Name text={text.names.red} side="left" max={max} dim={text.loser === "red"} />
      <Name text={text.names.blue} side="right" max={max} dim={text.loser === "blue"} />
      {result && text.event ? (
        <Centre style={{ bottom: 114, fontFamily: "text", fontSize: eventSize, lineHeight: 1, color: INK_2, whiteSpace: "nowrap" }}>{text.event}</Centre>
      ) : null}
      {result ? <Centre style={{ bottom: 44 }}><Logo src={logo} /></Centre> : null}
    </Stage>
  );
}

export function EventCard({ text, red, blue, cage, logo }: Assets & { text: EventCardText; red: Figure | null; blue: Figure | null }) {
  return (
    <Stage
      cage={cage}
      figures={
        <>
          <FigureImage figure={red} side="left" />
          <FigureImage figure={blue} side="right" />
        </>
      }
    >
      <Centre style={{ top: 38 }}><Logo src={logo} /></Centre>
      <Centre style={{ bottom: 142 }}><PlateBox plate={text.plate} size={96} max={W - EDGE * 2} /></Centre>
      <Centre style={{ bottom: 64, fontFamily: "text", fontSize: fitSize(text.line, W - EDGE * 2, 36, "text"), lineHeight: 1, whiteSpace: "nowrap" }}>
        {text.line}
      </Centre>
    </Stage>
  );
}

export function FighterCard({ text, figure, cage, logo }: Assets & { text: FighterCardText; figure: Figure | null }) {
  const left = 60;
  const max = 610;
  const last = upper(text.last);
  const lastSize = fitSize(last, max, 156, "name");
  return (
    <Stage cage={cage} figures={<FigureImage figure={figure} side="right" wide />}>
      {/* from the top, so that the first name is always over the cage's rail (y 125-155) */}
      <div style={{ position: "absolute", left, top: 84, width: max, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        {text.first ? (
          <div style={{ display: "flex", fontFamily: "text", fontSize: fitSize(text.first, max, 36, "text"), lineHeight: 1, color: INK_2, whiteSpace: "nowrap", textShadow: "0 2px 12px #000" }}>
            {text.first}
          </div>
        ) : null}
        <div style={{ display: "flex", marginTop: 4, fontFamily: "name", fontSize: lastSize, lineHeight: 1, whiteSpace: "nowrap", textShadow: "0 5px 18px #000" }}>{last}</div>
        {text.record ? (
          <div style={{ display: "flex", marginTop: 14 }}><PlateBox plate={{ text: text.record, tone: "red" }} size={84} max={max} /></div>
        ) : null}
        {text.finishes ? (
          <div style={{ display: "flex", marginTop: 26, fontFamily: "text", fontSize: fitSize(text.finishes, max, 34, "text"), lineHeight: 1, whiteSpace: "nowrap", textShadow: "0 2px 12px #000" }}>
            {text.finishes}
          </div>
        ) : null}
      </div>
      <div style={{ position: "absolute", left, bottom: 44, display: "flex" }}><Logo src={logo} /></div>
    </Stage>
  );
}

// ------------------------------------------------------------- to a picture

const ASSETS = path.join(process.cwd(), "src", "lib", "share-card", "assets");
const uri = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`;

let kept: Promise<Assets & { fonts: { name: string; data: Buffer; weight: 700; style: "normal" }[] }> | null = null;

function loadAssets() {
  kept ??= (async () => {
    const [cage, logo, name, text] = await Promise.all([
      readFile(path.join(ASSETS, "jaula.jpg")),
      readFile(path.join(ASSETS, "logo.png")),
      readFile(path.join(ASSETS, "saira-name.ttf")),
      readFile(path.join(ASSETS, "saira-text.ttf")),
    ]);
    return {
      cage: uri("image/jpeg", cage),
      logo: uri("image/png", logo),
      fonts: [
        { name: "name", data: name, weight: 700 as const, style: "normal" as const },
        { name: "text", data: text, weight: 700 as const, style: "normal" as const },
      ],
    };
  })().catch((error) => {
    kept = null; // a failed read is not remembered
    throw error;
  });
  return kept;
}

/**
 * The card as the response of its `opengraph-image` route. Vercel's CDN keeps it
 * 10 minutes, so the result reaches the picture soon after the fight. It goes in
 * the header because `export const revalidate` keeps nothing in a route with [id]
 * and no generateStaticParams. No stale-while-revalidate: a chat asks ONCE and
 * keeps what it gets, and the old picture would stay there for good.
 */
const CACHE = "public, max-age=0, s-maxage=600";

export async function cardResponse(draw: (assets: Assets) => ReactNode): Promise<Response> {
  const { fonts, ...assets } = await loadAssets();
  const png = await new ImageResponse(<>{draw(assets)}</>, { ...CARD_SIZE, fonts }).arrayBuffer();
  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": CACHE } });
}

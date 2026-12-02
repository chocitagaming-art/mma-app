import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ClickToPlay } from "@/components/playback/click-to-play";
import { LiveEmbedPlayer } from "@/components/playback/live-embed-player";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";
import { embedVideoId } from "@/lib/youtube-thumbnail";

// THE PLAYERS' POSTER (the owner's review, 2-dic: «sin el octógono viejo»):
// the video's real thumbnail behind, the label over it, a square ▶. The same
// for the Hall of Fame's «Ver combate», the videos modal, UFC TV and the live
// event (poster-art.tsx). The thumbnail is the only thing asked from Google
// before the tap: no iframe until then (TurnSlot; salon.spec.ts measures it).

const render = (node: ReactNode) => renderToStaticMarkup(createElement(PlaybackTurnProvider, null, node));
const thumbs = (html: string) => [...html.matchAll(/<img[^>]*data-poster-thumb[^>]*>/g)].map((m) => m[0]);
const srcOf = (img: string) => /\bsrc="([^"]+)"/.exec(img)?.[1];

describe("embedVideoId", () => {
  it("reads the id of the live and UFC TV embed URLs", () => {
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/E2fUq7gT8z4?autoplay=1&mute=1&playsinline=1")).toBe(
      "E2fUq7gT8z4",
    );
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/AD5HnrXf5MY")).toBe("AD5HnrXf5MY");
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/AD5HnrXf5MY#t=3")).toBe("AD5HnrXf5MY");
  });
  it("null for anything that is not an 11-character id after /embed/", () => {
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/videoseries?list=PL123")).toBeNull();
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/abc")).toBeNull();
    expect(embedVideoId("https://www.youtube-nocookie.com/embed/E2fUq7gT8z4xx")).toBeNull();
    expect(embedVideoId("")).toBeNull();
  });
});

describe("the poster shows the video's thumbnail, not the octagon", () => {
  it("ClickToPlay («Ver combate» of the Hall of Fame): its video's hqdefault, the label and the hint", () => {
    const html = render(
      createElement(ClickToPlay, {
        videoId: "E2fUq7gT8z4",
        start: 6646,
        title: "Hughes vs Trigg",
        label: "Ver combate · UFC 52",
        note: "Pelea completa",
        tone: "gold",
      }),
    );
    const imgs = thumbs(html);
    expect(imgs).toHaveLength(1);
    expect(srcOf(imgs[0])).toBe("https://i.ytimg.com/vi/E2fUq7gT8z4/hqdefault.jpg");
    expect(imgs[0]).toContain('alt=""');
    expect(imgs[0]).toContain('loading="lazy"');
    expect(html).toContain("Ver combate · UFC 52");
    expect(html).toContain("Toca para ver · Pelea completa");
    expect(html).not.toMatch(/\boctagon\b/);
    expect(html).not.toContain("<iframe");
  });

  it("LiveEmbedPlayer (UFC TV and the live event): the thumbnail of the video in its embed URL", () => {
    const html = render(
      createElement(LiveEmbedPlayer, {
        id: "tv-bucle",
        src: "https://www.youtube-nocookie.com/embed/AD5HnrXf5MY?autoplay=1&mute=1&playsinline=1",
        title: "UFC TV · Peleas completas en bucle",
        label: "UFC TV · Peleas completas",
        watchUrl: "https://www.youtube.com/watch?v=AD5HnrXf5MY",
      }),
    );
    const imgs = thumbs(html);
    expect(imgs).toHaveLength(1);
    expect(srcOf(imgs[0])).toBe("https://i.ytimg.com/vi/AD5HnrXf5MY/hqdefault.jpg");
    expect(html).toContain("UFC TV · Peleas completas");
    expect(html).not.toMatch(/\boctagon\b/);
    expect(html).not.toContain("<iframe");
  });

  it("without a video id in the URL, no thumbnail and no broken <img>: the brand's glow", () => {
    const html = render(
      createElement(LiveEmbedPlayer, {
        id: "evento",
        src: "https://www.youtube-nocookie.com/embed/videoseries?list=PL123",
        title: "Directo",
        label: "Retransmisión oficial",
        watchUrl: "https://www.youtube.com/",
      }),
    );
    expect(thumbs(html)).toHaveLength(0);
    expect(html).toContain("Retransmisión oficial");
  });

  it("a poster of its own (the Shorts' monitor) still replaces it", () => {
    const html = render(
      createElement(ClickToPlay, {
        videoId: "E2fUq7gT8z4",
        title: "Short",
        label: "Short",
        poster: createElement("span", { "data-own-poster": "" }, "monitor"),
      }),
    );
    expect(html).toContain("data-own-poster");
    expect(thumbs(html)).toHaveLength(0);
  });

  it("h-7: the ▶ is a white outline square on dark glass, never the red fill; the Hall of Fame's gold stays gold", () => {
    const play = (html: string) => /<span data-poster-play="" class="([^"]+)"/.exec(html)?.[1].split(/\s+/) ?? [];
    const live = play(
      render(
        createElement(LiveEmbedPlayer, {
          id: "evento",
          src: "https://www.youtube-nocookie.com/embed/AD5HnrXf5MY?autoplay=1&mute=1&playsinline=1",
          title: "Directo",
          label: "Retransmisión oficial",
          watchUrl: "https://www.youtube.com/watch?v=AD5HnrXf5MY",
        }),
      ),
    );
    expect(live).toEqual(expect.arrayContaining(["size-[60px]", "text-white", "shadow-[inset_0_0_0_2px_#fff]", "group-hover:bg-white"]));
    expect(live.join(" ")).not.toMatch(/primary|tally/);
    const gold = play(
      render(createElement(ClickToPlay, { videoId: "E2fUq7gT8z4", title: "x", label: "Ver combate", tone: "gold" })),
    );
    expect(gold).toEqual(expect.arrayContaining(["size-14", "bg-[#f5c542]"]));
    expect(gold).not.toContain("text-white");
  });

  it("no player draws the octagon any more (source)", () => {
    for (const file of ["./click-to-play.tsx", "./live-embed-player.tsx", "./poster-art.tsx"]) {
      const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      expect(source, file).not.toMatch(/className="[^"]*\boctagon\b/);
      expect(source, file).not.toMatch(/"octagon /);
    }
  });
});

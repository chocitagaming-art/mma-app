import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";

// t1/careo-marco (the owner, 3-dic: «el careo oficial sigue teniendo aspecto
// de la web entera»). The face-off, the weigh-in, the press conference and a
// fight's video are BIG players (the 768 px column), so they wear the frame of
// the live player and UFC TV (h-7, option 2): square corners, the video's REAL
// thumbnail with the square white ▶ (PosterArt) and, under it, the broadcast
// band with the grey tag (VideoBand). Before this they kept the old rounded
// box with the round red ▶ (rounded-full bg-primary).

const paint = (props: Parameters<typeof FightVideoPlayer>[0]) =>
  renderToStaticMarkup(createElement(FightVideoPlayer, props));

const buttonClass = (html: string) => /<button[^>]*class="([^"]+)"/.exec(html)?.[1].split(/\s+/) ?? [];

describe("FightVideoPlayer: the live player's frame", () => {
  it("square, no border, no round red ▶: the old look is gone", () => {
    const html = paint({ videoId: "yGh-BJc5FZU", title: "UFC Vegas 123: Fighter Face-offs", label: "Careo oficial" });
    const cls = buttonClass(html);
    expect(cls).not.toContain("rounded-lg");
    expect(cls).not.toContain("border");
    expect(html).not.toContain("rounded-full");
    expect(html).not.toContain("bg-primary");
    // the box of the live poster: isolated (PosterArt's layers at -z-10), dark
    expect(cls).toEqual(expect.arrayContaining(["isolate", "aspect-video", "w-full", "bg-brand-ink"]));
    // the keyboard ring is the live poster's inset one (POSTER_FOCUS_CLASS)
    expect(cls).toEqual(expect.arrayContaining(["focus-visible:rounded-none", "focus-visible:outline-offset-[-3px]"]));
  });

  it("the square white ▶ of PosterArt, the label and the hint; still no iframe before the tap", () => {
    const html = paint({ videoId: "yGh-BJc5FZU", title: "Careo", label: "Careo oficial" });
    const play = /<span data-poster-play="" class="([^"]+)"/.exec(html)?.[1].split(/\s+/) ?? [];
    expect(play).toEqual(expect.arrayContaining(["size-[60px]", "text-white", "shadow-[inset_0_0_0_2px_#fff]"]));
    expect(play.some((c) => c.startsWith("rounded"))).toBe(false);
    expect(html).toContain(">Careo oficial</span>");
    expect(html).toContain("Toca para ver");
    expect(html).toContain('aria-label="Careo oficial: Careo"');
    expect(html).not.toContain("<iframe");
  });

  it("the real thumbnail: sddefault of THAT video (hqdefault is only the fallback), lazy, over the brand's glow", () => {
    const html = paint({ videoId: "yGh-BJc5FZU", title: "Careo", label: "Careo oficial" });
    const imgs = [...html.matchAll(/<img[^>]*data-poster-thumb[^>]*>/g)].map((m) => m[0]);
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toContain('src="https://i.ytimg.com/vi/yGh-BJc5FZU/sddefault.jpg"');
    expect(imgs[0]).toContain('loading="lazy"');
    // While a lazy thumbnail downloads (a phone reaches the face-off ~5,000 px
    // down, 383 ms measured), the box shows the glow, not an empty grey box:
    // the glow is painted BEFORE (under) the picture.
    expect(html.indexOf("radial-gradient")).toBeGreaterThan(-1);
    expect(html.indexOf("radial-gradient")).toBeLessThan(html.indexOf("data-poster-thumb"));
  });
});

describe("VideoBand: the band under the on-demand players", () => {
  const band = (title: string | null) =>
    renderToStaticMarkup(
      createElement(
        VideoBand,
        // children go as createElement's third argument (react/no-children-prop)
        { brand: "Careo oficial", title } as Parameters<typeof VideoBand>[0],
        createElement(FightVideoPlayer, { videoId: "yGh-BJc5FZU", title: title ?? "Careo · UFC", label: "Careo oficial" }),
      ),
    );

  it("the player first, then the band: grey «Vídeo» tag, the real title, the brand and the source", () => {
    const html = band("UFC Vegas 123: Fighter Face-offs");
    expect(html).toMatch(/^<div class="bcast-wrap" data-broadcast-state="video"><button/);
    expect(html).toContain('<div class="bcast">'); // never bcast--live
    expect(html).toContain('<span class="bcast__tag">Vídeo</span>');
    // the section has its own h2 «Careo oficial»: the band's heading is the title alone
    expect(html).toContain('<h3 class="bcast__t">UFC Vegas 123: Fighter Face-offs</h3>');
    expect(html).toContain('<p class="bcast__s"><b>Careo oficial</b> · Vídeo alojado en YouTube</p>');
    expect(html).not.toMatch(/canal oficial/i);
  });

  it("a replay says so in grey, never red", () => {
    const html = band("UFC 330 · Repetición");
    expect(html).toContain('data-broadcast-state="replay"');
    expect(html).toContain('<span class="bcast__tag">Repetición</span>');
    expect(html).not.toContain("bcast--live");
  });

  it("without a title: no heading, nothing written that the video did not say", () => {
    const html = band(null);
    expect(html).not.toContain('class="bcast__t"');
    expect(html).toContain('<span class="bcast__tag">Vídeo</span>');
  });
});

describe("every big on-demand player is in the band (source)", () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
  const SITES = [
    // ([d-6] the event page's face-off, press conference and weigh-in left this
    // list on 8-dic: their one player is a ClickToPlay in the turn manager,
    // inside its VideoBand: evento/event-videos.test.ts.)
    "../app/en-vivo/page.tsx",
    "../app/fights/[id]/page.tsx",
    "./event-weigh-ins.tsx",
  ];
  for (const site of SITES) {
    it(`${site}: each <FightVideoPlayer> sits inside a <VideoBand>, with no «monitor» look`, () => {
      const src = read(site);
      const players = src.split("<FightVideoPlayer").length - 1;
      expect(players, "no player found").toBeGreaterThan(0);
      for (const chunk of src.split("<FightVideoPlayer").slice(1)) {
        expect(chunk.slice(0, chunk.indexOf("/>"))).not.toContain("look=");
      }
      expect(src.split("<VideoBand").length - 1).toBe(players);
    });
  }
});

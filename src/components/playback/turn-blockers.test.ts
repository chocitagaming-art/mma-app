import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// What covers the page is a blocker of the turn manager (useTurnBlocker in
// playback-turn-provider.tsx): while it is open the AUTOMATIC player goes
// (YouTube: nothing in front of the player) and nothing starts on its own;
// what the visitor chose stays. What a blocker does is tested in
// turn-controller.test.ts; this pins WHO is one. The project's vitest runs
// without a DOM, so these are source guards; e2e/lo-que-tapa.spec.ts checks
// the same in a real browser.

function source(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

describe("turn blockers", () => {
  it("the videos lightbox (video-modal.tsx) blocks the turn for as long as it is mounted, i.e. open", () => {
    const modal = source("../video-modal.tsx");
    expect(modal).toMatch(/import \{ useTurnBlocker \} from "@\/components\/playback\/playback-turn-provider";/);
    // One name per modal (useId): two stacked modals were one entry in the
    // turn manager's Set, and closing the top one lifted the other's block.
    expect(modal).toMatch(/const blocker = `video-modal-\$\{useId\(\)\}`;/);
    expect(modal).toMatch(/useTurnBlocker\(blocker, true\);/);
    // It is only mounted while open: the facade renders it on `playing`.
    expect(source("../youtube-facade.tsx")).toMatch(/\{playing && lightbox && \(\s*<VideoModal/);
  });

  // R10 (18-oct-2026): its player is a TurnSlot (through ClickToPlay), started
  // on mount as the visitor's, and exempt from the modal's own blocker. No
  // iframe of its own any more: that one played outside the turn, and the
  // visitor's UFC TV went on playing behind it.
  it("and its player is in the turn: a ClickToPlay started on mount, with the modal's blocker as its own", () => {
    const modal = source("../video-modal.tsx");
    expect(modal).toMatch(/<ClickToPlay[\s\S]*?\bstartOnMount\b[\s\S]*?ownBlocker=\{blocker\}[\s\S]*?\/>/);
    expect(modal).not.toMatch(/<iframe/);
    const clip = source("./click-to-play.tsx");
    expect(clip).toMatch(/if \(!startOnMount\) return;\s*const result = userStart\(\);/);
    // Refused: the poster is a plain link to YouTube, announced as one.
    expect(clip).toMatch(/playsHere=\{!refused\}/);
    expect(clip).toMatch(/ownBlocker=\{ownBlocker\}/);
  });

  // Like the Hall of Fame's: what is behind is inert and two sentinels keep
  // Tab inside. Tab used to leave it and Enter opened a second modal on top.
  it("the videos lightbox keeps the focus inside: the page behind is inert, two sentinels wrap Tab", () => {
    const modal = source("../video-modal.tsx");
    expect(modal).toMatch(/for \(const el of silenced\) el\.inert = true;/);
    expect(modal).toMatch(/for \(const el of silenced\) el\.inert = false;/);
    expect(modal.match(/data-focus-sentinel onFocus=/g)).toHaveLength(2);
  });

  // glob-10: the window was rounded with a shadow and its ✕ a 36 px circle.
  // Measured in the browser in e2e/portada-noticias.spec.ts.
  it("🔴 the videos lightbox is square, with no shadow, and its ✕ is 44 px", () => {
    const classes = [...source("../video-modal.tsx").matchAll(/className="([^"]+)"/g)].map((m) => m[1]).join(" ");
    expect(classes).not.toMatch(/\brounded|\bshadow/);
    expect(classes).toMatch(/\bsize-11\b/);
  });

  it("the mobile menu blocks the turn while it is open", () => {
    expect(source("../site-header.tsx")).toMatch(/useTurnBlocker\("menu", open\);/);
  });

  // A menu left open after navigating kept every player blocked: /en-vivo
  // opened (from the EN VIVO chip) with the broadcast's ▶ dead.
  it("the mobile menu closes on every navigation: a new route, the logo and the EN VIVO chip", () => {
    const header = source("../site-header.tsx");
    // A new route closes it (state adjusted while rendering, no effect).
    expect(header).toMatch(
      /if \(menuPathname !== pathname\) \{\s*setMenuPathname\(pathname\);\s*setOpen\(false\);\s*\}/,
    );
    // The logo and the chip close it too (the logo on the home is the same
    // route: no change of path to catch).
    // (s22, 28-nov: the new logo's link is named «MMA Status, ir a la portada»;
    // before it was «MMA STATUS — inicio». Still measures that the logo closes it.)
    expect(header).toMatch(/<Link\s+href="\/"\s+aria-label="MMA Status, ir a la portada"\s+onClick=\{closeMenu\}/);
    // Remodelación s22: the header owns the single live fetch and hands it to the chip.
    expect(header).toMatch(/<LiveNavChip payload=\{payload\} now=\{now\} onNavigate=\{closeMenu\} \/>/);
    const chip = source("../live/live-nav-chip.tsx");
    expect(chip).toMatch(/<Link\s+href="\/en-vivo"\s+onClick=\{onNavigate\}/);
  });
});

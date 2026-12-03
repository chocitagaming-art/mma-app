import { describe, expect, it } from "vitest";

import {
  BROADCAST_STATE_LABEL,
  bandTitle,
  candidateBroadcastState,
  manualBroadcastState,
} from "@/lib/broadcast-state";

// h-7 (the owner, 2-dic): the band's tag is red ONLY for a real live. These
// are the rules that decide it, with no page around them.

describe("candidateBroadcastState: what UFC TV detected on YouTube", () => {
  it("on air with P0D → live («En directo», the only red one)", () => {
    expect(candidateBroadcastState({ liveBroadcastContent: "live", duration: "P0D" })).toBe("live");
  });
  it("on air with a duration of its own → premiere (a recorded video at an hour)", () => {
    expect(candidateBroadcastState({ liveBroadcastContent: "live", duration: "PT12M3S" })).toBe("premiere");
  });
  it("scheduled or over → video, never live", () => {
    expect(candidateBroadcastState({ liveBroadcastContent: "upcoming", duration: "P0D" })).toBe("video");
    expect(candidateBroadcastState({ liveBroadcastContent: "none", duration: "P0D" })).toBe("video");
    expect(candidateBroadcastState({ liveBroadcastContent: "none", duration: "PT1H" })).toBe("video");
  });
});

describe("manualBroadcastState: an id written by hand is never «En directo»", () => {
  it("a title that says «repetición» → replay", () => {
    expect(manualBroadcastState("UFC Fight Night: Prochazka vs. Stirling · En directo (repetición)")).toBe("replay");
    expect(manualBroadcastState("REPETICION del evento")).toBe("replay");
  });
  it("anything else, «¡EN VIVO!» included, or no title → video", () => {
    expect(manualBroadcastState("UFC 330 | Previa del Evento ¡EN VIVO!")).toBe("video");
    expect(manualBroadcastState("UFC 330 · En directo")).toBe("video");
    expect(manualBroadcastState(null)).toBe("video");
    expect(manualBroadcastState(undefined)).toBe("video");
  });
});

describe("the tag's words (the maqueta's)", () => {
  it("En directo / Estreno / Repetición / Vídeo", () => {
    expect(BROADCAST_STATE_LABEL).toEqual({
      live: "En directo",
      premiere: "Estreno",
      replay: "Repetición",
      video: "Vídeo",
    });
  });
});

describe("bandTitle: the state is on the tag, not repeated in the title", () => {
  it("cuts a trailing « · En directo…» or « · Repetición…» the tag already says", () => {
    expect(bandTitle("UFC Fight Night: Prochazka vs. Stirling · En directo (repetición)", "replay")).toBe(
      "UFC Fight Night: Prochazka vs. Stirling",
    );
    expect(bandTitle("UFC 330 · Repetición", "replay")).toBe("UFC 330");
    expect(bandTitle("UFC 330 · En directo", "live")).toBe("UFC 330");
  });
  it("keeps « · En directo» when the tag does NOT say it (a live pinned by hand is grey «Vídeo»)", () => {
    // The title is the only place left that tells it is live: the tag cannot.
    expect(bandTitle("UFC 330 · Ceremonial de pesaje · En directo", "video")).toBe(
      "UFC 330 · Ceremonial de pesaje · En directo",
    );
    expect(bandTitle("UFC 330 · En directo", "premiere")).toBe("UFC 330 · En directo");
    expect(bandTitle("UFC 330 · Repetición", "video")).toBe("UFC 330 · Repetición");
    expect(bandTitle("UFC 330 · Repetición", "live")).toBe("UFC 330 · Repetición");
  });
  it("leaves YouTube's own titles alone", () => {
    expect(bandTitle("#UFCVegas121: Previa del Evento ¡EN VIVO!", "live")).toBe(
      "#UFCVegas121: Previa del Evento ¡EN VIVO!",
    );
    expect(bandTitle("UFC 332 Prelims LIVE", "live")).toBe("UFC 332 Prelims LIVE");
    expect(bandTitle("En directo · UFC 330", "live")).toBe("En directo · UFC 330");
  });
  it("cuts only the « · En directo» piece, never what follows it (Codex, 3-dic)", () => {
    expect(bandTitle("UFC 330 · En directo · Preliminares en español", "live")).toBe(
      "UFC 330 · Preliminares en español",
    );
    expect(bandTitle("UFC 330 · Repetición · Cartelera estelar", "replay")).toBe("UFC 330 · Cartelera estelar");
    expect(bandTitle("UFC 330 · En directo (repetición) · Pesaje", "replay")).toBe("UFC 330 · Pesaje");
    // a piece that only STARTS with the words is the owner's text, not the state
    expect(bandTitle("UFC 330 · En directo desde Las Vegas", "live")).toBe("UFC 330 · En directo desde Las Vegas");
  });
  it("never leaves the band without a title", () => {
    expect(bandTitle(" · En directo", "live")).toBe("· En directo");
  });
});

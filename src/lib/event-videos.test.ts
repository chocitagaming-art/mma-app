import { describe, expect, it } from "vitest";

import { buildEventVideos, isPostFightPress, madridToday, weighInDay, type EventVideosInput } from "@/lib/event-videos";

// [d-6] (8-dic-2026) «Vídeos de la velada»: the face-off, the press conference
// and the weigh-in of /eventos/[id] in ONE player with a list beside it
// (maqueta-d-6, options 1.1, 2.2 and 3.1 chosen by the owner).

const NONE: EventVideosInput = {
  eventName: "UFC 335: Pereira vs. Ankalaev 3",
  eventDate: "2026-12-12",
  upcoming: true,
  countdownVideoId: null,
  countdownVideoTitle: null,
  faceoffVideoId: null,
  faceoffVideoTitle: null,
  pressVideoId: null,
  pressVideoTitle: null,
  weighinVideoId: null,
  weighinVideoTitle: null,
  // Thursday 10 Dec 2026 in Madrid, two days before the night: the maqueta's «jueves».
  today: "2026-12-10",
  hasWeighIns: false,
};

const ALL: EventVideosInput = {
  ...NONE,
  upcoming: false,
  faceoffVideoId: "careo123456",
  faceoffVideoTitle: "UFC 335: Faceoffs",
  pressVideoId: "prensa12345",
  pressVideoTitle: "UFC 335: Pre-Fight Press Conference",
  weighinVideoId: "pesaje12345",
  weighinVideoTitle: "UFC 335 Official Weigh-Ins",
};

const kinds = (input: EventVideosInput) => buildEventVideos(input).sources.map((s) => s.kind);

describe("buildEventVideos: which videos go in the list, and in what order", () => {
  it("nothing at all: no sources and no default (the page draws no player)", () => {
    expect(buildEventVideos(NONE)).toEqual({ sources: [], defaultKind: null, weighInAhead: true });
  });

  it("all three, in publication order: careo, rueda de prensa, pesaje (1.1)", () => {
    expect(kinds(ALL)).toEqual(["careo", "prensa", "pesaje"]);
  });

  it("each one carries its id, its label and its REAL title", () => {
    const [careo, prensa, pesaje] = buildEventVideos(ALL).sources;
    expect(careo).toMatchObject({ videoId: "careo123456", label: "Careo oficial", title: "UFC 335: Faceoffs" });
    expect(prensa).toMatchObject({ videoId: "prensa12345", label: "Rueda de prensa", title: "UFC 335: Pre-Fight Press Conference" });
    expect(pesaje).toMatchObject({ videoId: "pesaje12345", label: "Pesaje oficial", title: "UFC 335 Official Weigh-Ins" });
  });

  it("without a title: null on screen, and the fallback «Careo · <evento>» only for the accessible name", () => {
    const [careo, prensa, pesaje] = buildEventVideos({
      ...ALL,
      faceoffVideoTitle: null,
      pressVideoTitle: null,
      weighinVideoTitle: null,
    }).sources;
    expect(careo.title).toBeNull();
    expect(careo.fallbackTitle).toBe("Careo · UFC 335: Pereira vs. Ankalaev 3");
    expect(prensa.fallbackTitle).toBe("Rueda de prensa · UFC 335: Pereira vs. Ankalaev 3");
    expect(pesaje.fallbackTitle).toBe("Pesaje · UFC 335: Pereira vs. Ankalaev 3");
  });

  it("the same id is never listed twice: the press conference yields to the face-off and to the weigh-in", () => {
    expect(kinds({ ...ALL, pressVideoId: ALL.faceoffVideoId })).toEqual(["careo", "pesaje"]);
    expect(kinds({ ...ALL, pressVideoId: ALL.weighinVideoId })).toEqual(["careo", "pesaje"]);
  });

  it("…and the face-off yields to the weigh-in (as the room of /en-vivo does)", () => {
    expect(kinds({ ...ALL, faceoffVideoId: ALL.weighinVideoId })).toEqual(["prensa", "pesaje"]);
  });

  it("a blank id is no video", () => {
    expect(kinds({ ...ALL, faceoffVideoId: "  ", pressVideoId: "" })).toEqual(["pesaje"]);
  });
});

describe("buildEventVideos: the one that plays first is the LAST published (2.2)", () => {
  it("Thursday, only the face-off: the face-off (not an empty player)", () => {
    const v = buildEventVideos({ ...NONE, faceoffVideoId: "careo123456" });
    expect(v.defaultKind).toBe("careo");
  });

  it("Friday, face-off and weigh-in: the weigh-in", () => {
    const v = buildEventVideos({ ...NONE, faceoffVideoId: "careo123456", weighinVideoId: "pesaje12345" });
    expect(v.defaultKind).toBe("pesaje");
  });

  it("face-off and a pre-fight press conference: the press conference", () => {
    const v = buildEventVideos({ ...NONE, faceoffVideoId: "careo123456", pressVideoId: "prensa12345", pressVideoTitle: "UFC 335 Press Conference" });
    expect(v.defaultKind).toBe("prensa");
  });

  it("all three with a pre-fight press conference: the weigh-in", () => {
    expect(buildEventVideos(ALL).defaultKind).toBe("pesaje");
  });

  it("a POST-fight press conference is published after the night: it plays first, and the list keeps its order (as the maqueta)", () => {
    const v = buildEventVideos({ ...ALL, pressVideoTitle: "UFC 335: Post-Fight Press Conference" });
    expect(v.sources.map((s) => s.kind)).toEqual(["careo", "prensa", "pesaje"]);
    expect(v.defaultKind).toBe("prensa");
  });
});

// [countdown] (11-dic-2026) The UFC «Countdown» episode is the first video of
// the week: it goes FIRST in the list, and plays first only while it is the
// only one (the last published still plays first). Real case: UFC 335's,
// pNMSq3ligSo, «UFC 335 Countdown - Full Episode», published on 6-dic.
describe("buildEventVideos: the Countdown, the first video of the week", () => {
  const COUNTDOWN = { countdownVideoId: "pNMSq3ligSo", countdownVideoTitle: "UFC 335 Countdown - Full Episode" };

  it("with the countdown: four entries, in the week's order (countdown, careo, rueda de prensa, pesaje)", () => {
    expect(kinds({ ...ALL, ...COUNTDOWN })).toEqual(["countdown", "careo", "prensa", "pesaje"]);
  });

  it("it carries its id, the label «Countdown» and its REAL title", () => {
    const [countdown] = buildEventVideos({ ...ALL, ...COUNTDOWN }).sources;
    expect(countdown).toMatchObject({
      kind: "countdown",
      videoId: "pNMSq3ligSo",
      label: "Countdown",
      title: "UFC 335 Countdown - Full Episode",
      soon: null,
    });
  });

  it("without a title: null on screen, and «Countdown · <evento>» only for the accessible name", () => {
    const [countdown] = buildEventVideos({ ...ALL, countdownVideoId: "pNMSq3ligSo", countdownVideoTitle: "  " }).sources;
    expect(countdown.title).toBeNull();
    expect(countdown.fallbackTitle).toBe("Countdown · UFC 335: Pereira vs. Ankalaev 3");
  });

  it("the countdown is not listed again when the broadcast block above plays it (Codex, 11-dic)", () => {
    expect(kinds({ ...ALL, ...COUNTDOWN, broadcastVideoId: " pNMSq3ligSo " })).toEqual(["careo", "prensa", "pesaje"]);
    // another live video above: the countdown stays
    expect(kinds({ ...ALL, ...COUNTDOWN, broadcastVideoId: "qM-h-OudTqM" })).toEqual(["countdown", "careo", "prensa", "pesaje"]);
  });

  it("without the countdown the list is exactly today's", () => {
    expect(kinds(ALL)).toEqual(["careo", "prensa", "pesaje"]);
    expect(buildEventVideos({ ...ALL, countdownVideoId: " " }).sources.map((s) => s.kind)).toEqual(["careo", "prensa", "pesaje"]);
  });

  it("a countdown with the same id as another video is not listed twice (the other one stays)", () => {
    expect(kinds({ ...ALL, countdownVideoId: ALL.faceoffVideoId })).toEqual(["careo", "prensa", "pesaje"]);
    expect(kinds({ ...ALL, countdownVideoId: ALL.pressVideoId })).toEqual(["careo", "prensa", "pesaje"]);
    expect(kinds({ ...ALL, countdownVideoId: ALL.weighinVideoId })).toEqual(["careo", "prensa", "pesaje"]);
    // …even when that other one yielded to the weigh-in itself
    expect(kinds({ ...ALL, faceoffVideoId: ALL.weighinVideoId, countdownVideoId: ` ${ALL.weighinVideoId} ` })).toEqual(["prensa", "pesaje"]);
  });

  it("the last published still plays first: with the face-off out, the face-off", () => {
    const v = buildEventVideos({ ...NONE, ...COUNTDOWN, faceoffVideoId: "careo123456" });
    expect(v.sources.map((s) => s.kind)).toEqual(["countdown", "careo", "pesaje"]);
    expect(v.defaultKind).toBe("careo");
    expect(buildEventVideos({ ...ALL, ...COUNTDOWN }).defaultKind).toBe("pesaje");
  });

  it("the Monday, only the countdown: it plays, and the weigh-in waits «Pronto» beside it", () => {
    const v = buildEventVideos({ ...NONE, ...COUNTDOWN, today: "2026-12-07" });
    expect(v.defaultKind).toBe("countdown");
    expect(v.sources.map((s) => [s.kind, s.videoId])).toEqual([
      ["countdown", "pNMSq3ligSo"],
      ["pesaje", null],
    ]);
  });
});

describe("isPostFightPress: the only date the data gives is the title's", () => {
  it.each([
    "UFC Riyadh: Post-Fight Press Conference",
    "UFC 333 Post Fight Press Conference",
    "UFC 335 postfight press conference",
    "Rueda de prensa posterior al UFC 335",
    "Rueda de prensa tras la velada | UFC 335",
    "UFC 335: rueda de prensa post-combate",
  ])("«%s» is after the night", (title) => {
    expect(isPostFightPress(title)).toBe(true);
  });

  it.each([
    "UFC 335: Pre-Fight Press Conference",
    "UFC 333: CONFERENCIA DE PRENSA COMPLETA EN ESPAÑOL",
    "UFC 335 Press Conference",
  ])("«%s» is before it", (title) => {
    expect(isPostFightPress(title)).toBe(false);
  });

  it("no title: before (the plain order careo < rueda < pesaje)", () => {
    expect(isPostFightPress(null)).toBe(false);
  });
});

describe("buildEventVideos: the weigh-in still to come («Pronto», as the maqueta's Thursday)", () => {
  it("an upcoming event with a video but no weigh-in video lists the weigh-in, disabled, with its day", () => {
    const v = buildEventVideos({ ...NONE, faceoffVideoId: "careo123456" });
    expect(v.sources.map((s) => s.kind)).toEqual(["careo", "pesaje"]);
    const pesaje = v.sources[1];
    expect(pesaje.videoId).toBeNull();
    expect(pesaje.soon).toBe("Vie 11 dic · aún no publicado");
    expect(v.defaultKind).toBe("careo");
  });

  it("a past event without a weigh-in video does not promise one", () => {
    expect(kinds({ ...NONE, upcoming: false, faceoffVideoId: "careo123456" })).toEqual(["careo"]);
  });

  it("with no video at all there is no player, so no «Pronto» either", () => {
    expect(buildEventVideos(NONE).sources).toEqual([]);
  });

  it("no event date: no «Pronto» (its day is unknown)", () => {
    expect(kinds({ ...NONE, eventDate: null, faceoffVideoId: "careo123456" })).toEqual(["careo"]);
  });

  it("Friday, the weigh-in day itself, no weights yet: still «Pronto»", () => {
    expect(kinds({ ...NONE, today: "2026-12-11", faceoffVideoId: "careo123456" })).toEqual(["careo", "pesaje"]);
  });

  it("Friday with weights, no weigh-in video: no «Pronto» (the table under the player already has them)", () => {
    const v = buildEventVideos({ ...NONE, today: "2026-12-11", hasWeighIns: true, faceoffVideoId: "careo123456" });
    expect(v.sources.map((s) => s.kind)).toEqual(["careo"]);
    expect(v.sources.some((s) => s.soon != null)).toBe(false);
  });

  it("Saturday, weigh-in day already past: no «Pronto» for a Friday that is gone", () => {
    const v = buildEventVideos({ ...NONE, today: "2026-12-12", faceoffVideoId: "careo123456" });
    expect(v.sources.map((s) => s.kind)).toEqual(["careo"]);
  });
});

describe("buildEventVideos: weighInAhead, the weigh-in still to come (the band's «la víspera…»)", () => {
  it("Thursday and Friday of an upcoming event: ahead", () => {
    expect(buildEventVideos({ ...NONE, faceoffVideoId: "careo123456" }).weighInAhead).toBe(true);
    expect(buildEventVideos({ ...NONE, today: "2026-12-11", faceoffVideoId: "careo123456" }).weighInAhead).toBe(true);
  });

  it("Saturday, the night itself (the event is still «upcoming»): not ahead any more", () => {
    expect(buildEventVideos({ ...NONE, today: "2026-12-12", faceoffVideoId: "careo123456" }).weighInAhead).toBe(false);
  });

  it("a past event, or one without a date: never ahead", () => {
    expect(buildEventVideos({ ...NONE, upcoming: false, faceoffVideoId: "careo123456" }).weighInAhead).toBe(false);
    expect(buildEventVideos({ ...NONE, eventDate: null, faceoffVideoId: "careo123456" }).weighInAhead).toBe(false);
  });
});

describe("madridToday: the civil day in Madrid, never the process's (Vercel runs in UTC)", () => {
  it("23:30 UTC on Friday 11 Dec is already Saturday 12 in Madrid", () => {
    expect(madridToday(new Date("2026-12-11T23:30:00Z"))).toBe("2026-12-12");
  });

  it("22:59 UTC on Friday 11 Dec is still Friday 11 in Madrid", () => {
    expect(madridToday(new Date("2026-12-11T22:59:00Z"))).toBe("2026-12-11");
  });

  it("summer time: 22:30 UTC on 31 Jul is 1 Aug in Madrid", () => {
    expect(madridToday(new Date("2026-07-31T22:30:00Z"))).toBe("2026-08-01");
  });
});

describe("weighInDay: the day before the night, at the venue", () => {
  it("Saturday 12 Dec 2026 → Friday 11", () => {
    expect(weighInDay("2026-12-12")).toEqual({
      iso: "2026-12-11",
      corto: "vie 11 dic",
      largo: "viernes 11 de diciembre",
      dia: "viernes 11",
      mes: "dic",
      mesLargo: "diciembre",
    });
  });

  it("across a month: Saturday 1 Aug → Friday 31 Jul", () => {
    expect(weighInDay("2026-08-01")?.corto).toBe("vie 31 jul");
    expect(weighInDay("2026-08-01")?.iso).toBe("2026-07-31");
  });

  it("a timestamp-ish date still counts by its civil day", () => {
    expect(weighInDay("2026-12-12T00:00:00")?.corto).toBe("vie 11 dic");
  });

  it("no date or a broken one: null", () => {
    expect(weighInDay(null)).toBeNull();
    expect(weighInDay("pronto")).toBeNull();
  });
});

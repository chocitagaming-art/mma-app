import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventCountdown, clockUnits } from "@/components/home/event-countdown";

// Review of 8-dic-2026, finding 6: «La sala» heads its clock «Hora de España»,
// but the countdown drew UTC in the first HTML and the visitor's zone after.
// With timeZone="Europe/Madrid" every visible hour and the timer's name are
// Madrid's from the very first render (server and client agree: no mismatch).

// 22:00 UTC on a December Saturday = 23:00 in Madrid (CET, UTC+1).
const TIMES = {
  eventDate: null,
  earlyPrelimsTime: null,
  prelimsTime: null,
  startTime: "2026-12-12T22:00:00Z",
};

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(EventCountdown, { ...TIMES, look: "clock", ...props } as never));

describe("EventCountdown · the zone of its hours", () => {
  it("timeZone=\"Europe/Madrid\": the first HTML already says 23:00, not 22:00 (UTC)", () => {
    const html = render({ timeZone: "Europe/Madrid" });
    expect(html).toContain("Estelar <b>23:00</b>");
    expect(html).not.toContain("<b>22:00</b>");
  });

  it("timeZone=\"Europe/Madrid\": the timer's accessible name too", () => {
    const html = render({ timeZone: "Europe/Madrid" });
    expect(html).toContain("Cuenta atrás hasta el estelar del sábado 12 de diciembre a las 23:00");
  });

  // [ev-13] /ufc-hoy's clock; everyone else keeps the seconds and the segments
  it("seconds and segments can go, one by one", () => {
    expect(clockUnits(90_061).map((u) => u.label)).toEqual(["días", "horas", "min", "seg"]);
    expect(clockUnits(90_061, { seconds: false })).toEqual([
      { label: "días", value: 1 },
      { label: "horas", value: 1 },
      { label: "min", value: 1 },
    ]);
    expect(clockUnits(59, { seconds: false }).at(-1)).toEqual({ label: "min", value: 1 });
    expect(clockUnits(0, { seconds: false }).at(-1)).toEqual({ label: "min", value: 0 });
    expect(render({})).toContain("<small>seg</small>");
    const html = render({ seconds: false, segments: false });
    expect(html).not.toContain("<small>seg</small>");
    expect(html).not.toContain("clock__sub");
  });

  it("without it, everything as before: UTC on the server (the visitor's zone once mounted)", () => {
    const html = render({});
    expect(html).toContain("Estelar <b>22:00</b>");
  });
});

describe("«La sala» fixes Madrid under its «Hora de España»", () => {
  it("live-idle.tsx passes timeZone=\"Europe/Madrid\" to its clock", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/live/live-idle.tsx", "utf8");
    expect(src).toMatch(/<EventCountdown\s+look="clock"[\s\S]{0,200}timeZone="Europe\/Madrid"/);
  });
});

// [d-20 retoques] «La sala» never draws «00 días» (the owner, 8-dic-2026): an explicit
// option, hideZeroDays, that only the room passes. The home and the fighter page keep
// their four boxes as always.
describe("clockUnits · the units of the «clock» look", () => {
  const labels = (u: ReturnType<typeof clockUnits>) => u.map((x) => x.label);
  const FIVE_HOURS = 5 * 3600 + 7 * 60 + 9;

  it("without the option: always the four units, «00 días» included", () => {
    expect(labels(clockUnits(FIVE_HOURS))).toEqual(["días", "horas", "min", "seg"]);
    expect(clockUnits(FIVE_HOURS)[0].value).toBe(0);
  });

  it("hideZeroDays: with 0 days the box of days is not drawn", () => {
    const units = clockUnits(FIVE_HOURS, { hideZeroDays: true });
    expect(labels(units)).toEqual(["horas", "min", "seg"]);
    expect(units.map((u) => u.value)).toEqual([5, 7, 9]);
  });

  it("hideZeroDays: one day or more keeps it", () => {
    expect(labels(clockUnits(86_400 + FIVE_HOURS, { hideZeroDays: true }))).toEqual(["días", "horas", "min", "seg"]);
  });

  it("hideZeroDays before mounting (no clock yet, «--»): the four boxes, as the server drew them", () => {
    expect(labels(clockUnits(null, { hideZeroDays: true }))).toEqual(["días", "horas", "min", "seg"]);
  });
});

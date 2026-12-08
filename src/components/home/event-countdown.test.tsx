import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventCountdown } from "@/components/home/event-countdown";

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

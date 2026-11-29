import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventScheduleLine } from "@/components/event-schedule";

// s12 (s22, tanda 4, 29-nov): the schedule line of /eventos/[id] in Spanish.
// Until then it read «Early Prelims 00:00 · Prelims 02:00 · Estelar 04:00».

describe("EventScheduleLine", () => {
  it("«Preliminares tempranas · Preliminares · Estelar», nunca «Prelims»", () => {
    const html = renderToStaticMarkup(
      createElement(EventScheduleLine, {
        earlyPrelimsTime: "2026-12-05 13:00:00+00",
        prelimsTime: "2026-12-05 15:00:00+00",
        startTime: "2026-12-05 18:00:00+00",
      }),
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Preliminares tempranas 13:00");
    expect(text).toContain("Preliminares 15:00");
    expect(text).toMatch(/Estelar 18:00/);
    expect(text).not.toMatch(/Prelims/);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventNav } from "@/components/evento/event-nav";
import type { EventNeighbour } from "@/lib/types";

// [n-30] «Otras veladas» (final/v2/evento-proximo.html §4 and evento-pasado.html):
// «Anterior · 21 nov», the fight's name, the card and the place.

const event = (over: Partial<EventNeighbour> = {}): EventNeighbour => ({
  id: 1100,
  name: "UFC Fight Night: Prochazka vs. Stirling",
  eventDate: "2026-11-21",
  startTime: "2026-11-21 18:00:00+00",
  prelimsTime: null,
  earlyPrelimsTime: null,
  location: "ABHA Arena, Doha, Qatar",
  ...over,
});

const next = event({
  id: 1097,
  name: "UFC 335: Oliveira vs. Lopes",
  eventDate: "2026-12-12",
  // 13-dic in UTC and in Spain (03:00): still the night of the 12th.
  startTime: "2026-12-13 02:00:00+00",
  location: "T-Mobile Arena, Las Vegas, NV, United States",
});

const render = (prev: EventNeighbour | null, nxt: EventNeighbour | null, eventDate: string | null = "2026-12-05", now = new Date("2027-03-01T12:00:00Z")) =>
  renderToStaticMarkup(createElement(EventNav, { prev, next: nxt, eventDate, now }));
const links = (html: string) =>
  [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [
    m[1],
    m[2].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/^\||\|$/g, ""),
  ]);

describe("EventNav", () => {
  it("both: the label with its day, the fight without its series, the card and the place", () => {
    const html = render(event(), next);
    expect(html).toContain('<section class="band band--2 band--tight" aria-label="Otras veladas">');
    expect(html).toContain('<nav class="wrap evnav" aria-label="Velada anterior y siguiente">');
    expect(links(html)).toEqual([
      ["/eventos/1100", "Anterior · 21 nov|Prochazka vs. Stirling|UFC Fight Night · ABHA Arena, Doha"],
      ["/eventos/1097", "Siguiente · 12 dic|Oliveira vs. Lopes|UFC 335 · T-Mobile Arena, Las Vegas"],
    ]);
  });

  it("another year says its year", () => {
    const html = render(event(), event({ id: 1104, eventDate: "2027-01-16", startTime: "2027-01-17 01:00:00+00" }), "2026-12-12");
    expect(links(html).map((l) => l[1].split("|")[0])).toEqual(["Anterior · 21 nov", "Siguiente · 16 ene 2027"]);
  });

  it("[fecha-velada] still to come: its night in Spain; once started, the plain day", () => {
    const rodriguez = event({ id: 1104, eventDate: "2027-01-16", startTime: "2027-01-17 01:00:00+00" });
    const label = (iso: string) => links(render(null, rodriguez, "2026-12-12", new Date(iso)))[0][1].split("|")[0];
    expect(label("2026-12-14T12:00:00Z")).toBe("Siguiente · Noche del sáb 16 al dom 17 ene");
    expect(label("2027-01-17T12:00:00Z")).toBe("Siguiente · 16 ene 2027");
  });

  it("no rivals yet: «Rivales por anunciar», as on /eventos", () => {
    const html = render(null, event({ id: 1109, name: "UFC Fight Night: TBD vs. TBD", location: "Meta APEX, Las Vegas, NV, United States" }));
    expect(links(html)).toEqual([["/eventos/1109", "Siguiente · 21 nov|Rivales por anunciar|UFC Fight Night · Meta APEX, Las Vegas"]]);
    expect(html).not.toContain("TBD");
  });

  it("no place and no series: no stray «·», no empty line", () => {
    const noPlace = links(render(event({ location: null }), null))[0][1];
    expect(noPlace).toBe("Anterior · 21 nov|Prochazka vs. Stirling|UFC Fight Night");
    const bare = render(event({ name: "UFC 48", location: "" }), null);
    expect(links(bare)[0][1]).toBe("Anterior · 21 nov|UFC 48");
    expect(bare).not.toContain("<small");
  });

  it("the first or the last event: one box; with none, no band at all", () => {
    expect(links(render(null, next)).map((l) => l[0])).toEqual(["/eventos/1097"]);
    expect(links(render(event(), null)).map((l) => l[0])).toEqual(["/eventos/1100"]);
    expect(render(null, null)).toBe("");
  });
});

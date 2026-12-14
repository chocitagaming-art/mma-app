import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ForecastHistory, HistoryRow } from "@/lib/forecasts";

// [p-5] The link of section 8 of /como-predecimos: it talks about the saved
// forecasts, so it goes to the last night that has them measured, at its
// history; and to the list of events when the base cannot say which one.

const data: { history: () => Promise<ForecastHistory | null> } = { history: async () => null };
vi.mock("@/lib/queries/model-forecasts", () => ({ getForecastHistory: () => data.history() }));

const { UltimaVelada, VerVeladas } = await import("@/app/como-predecimos/ver-veladas");

const row = (eventId: number, date: string, over: Partial<HistoryRow> = {}): HistoryRow => ({
  eventId,
  name: `Velada ${eventId}`,
  date,
  fights: 14,
  sources: ["model", "casas"],
  finished: true,
  measured: true,
  scores: {},
  ...over,
});
// Newest first, as buildForecastHistory returns them.
const history = (rows: HistoryRow[]): ForecastHistory => ({ rows, measured: rows.filter((r) => r.measured).length, totals: {} });

const link = async () => {
  const html = renderToStaticMarkup(await UltimaVelada());
  return { href: html.match(/href="([^"]*)"/)?.[1], text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() };
};
const FALLBACK = { href: "/eventos", text: "Los dos, sobre los mismos combates Debajo de los pronósticos de cada velada guardada Ver eventos" };

beforeEach(() => {
  data.history = async () => null;
});

describe("the link to the saved nights [p-5]", () => {
  it("goes to the last measured night, at its history, and says so", async () => {
    data.history = async () => history([row(1106, "2026-12-12"), row(1105, "2026-12-05")]);
    const { href, text } = await link();
    expect(href).toBe("/eventos/1106#historial");
    expect(text).toMatch(/Ver los de la última velada$/);
  });

  it("a night frozen on Friday and not fought yet is not «la última velada»", async () => {
    data.history = async () =>
      history([row(1107, "2026-12-19", { finished: false, measured: false }), row(1106, "2026-12-12")]);
    expect((await link()).href).toBe("/eventos/1106#historial");
  });

  it("nothing measured, a failed read (null) or a read that throws: the list of events, as before", async () => {
    data.history = async () => history([row(1107, "2026-12-19", { finished: false, measured: false })]);
    expect(await link()).toEqual(FALLBACK);
    data.history = async () => null;
    expect(await link()).toEqual(FALLBACK);
    data.history = () => Promise.reject(new Error("boom"));
    expect(await link()).toEqual(FALLBACK);
  });

  it("while the base answers the page is not held: the list of events is there", () => {
    data.history = () => new Promise(() => {});
    expect(renderToStaticMarkup(createElement(VerVeladas))).toContain('href="/eventos"');
  });
});

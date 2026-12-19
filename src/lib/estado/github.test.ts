import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { aIssues, leerAlarmasGithub } from "@/lib/estado/github";

const crudo = (o: Record<string, unknown> = {}) => ({
  number: 171,
  title: "🔴 Monitor: la web tiene problemas",
  state: "open",
  labels: [{ name: "monitor" }],
  created_at: "2026-12-19T20:27:00Z",
  updated_at: "2026-12-19T20:27:00Z",
  closed_at: null,
  comments: 0,
  html_url: "https://github.com/chocitagaming-art/mma-ingesta/issues/171",
  ...o,
});

describe("aIssues", () => {
  it("turns GitHub's answer into Issues, with the label names", () => {
    expect(aIssues("mma-ingesta", [crudo()])).toEqual([
      {
        repo: "mma-ingesta",
        number: 171,
        title: "🔴 Monitor: la web tiene problemas",
        state: "open",
        labels: ["monitor"],
        createdAt: "2026-12-19T20:27:00Z",
        updatedAt: "2026-12-19T20:27:00Z",
        closedAt: null,
        comments: 0,
        url: "https://github.com/chocitagaming-art/mma-ingesta/issues/171",
      },
    ]);
  });
  it("leaves pull requests out (the /issues endpoint returns them too)", () => {
    expect(aIssues("mma-app", [crudo({ pull_request: { url: "x" } })])).toEqual(
      [],
    );
  });
  it("throws on an answer that is not a list or an Issue without its fields: that is not «no alarms»", () => {
    expect(() =>
      aIssues("mma-app", { message: "API rate limit exceeded" }),
    ).toThrow(/no es una lista/);
    expect(() =>
      aIssues("mma-app", [crudo({ created_at: undefined })]),
    ).toThrow(/sin sus campos/);
  });
});

describe("leerAlarmasGithub", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads both repos, with our User-Agent and a 3 s limit", async () => {
    const llamadas: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      llamadas.push([url, init]);
      return new Response(
        JSON.stringify(url.includes("mma-app") ? [] : [crudo()]),
        { status: 200 },
      );
    });
    const issues = await leerAlarmasGithub();
    expect(issues?.map((i) => i.number)).toEqual([171]);
    expect(
      llamadas.map(([u]) => u.split("/repos/")[1].split("/issues")[0]),
    ).toEqual(["chocitagaming-art/mma-ingesta", "chocitagaming-art/mma-app"]);
    expect(
      (llamadas[0][1].headers as Record<string, string>)["user-agent"],
    ).toBe("MMAStatusBot/1.0 (+https://mmastatus.app)");
    expect(llamadas[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("github_no_contesta: a 403 of the limit, a time-out or a network error → null, never an empty list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    expect(await leerAlarmasGithub()).toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new DOMException(
        "The operation was aborted due to timeout",
        "TimeoutError",
      );
    });
    expect(await leerAlarmasGithub()).toBeNull();
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("mma-app")
        ? Promise.reject(new TypeError("fetch failed"))
        : new Response("[]", { status: 200 }),
    );
    expect(await leerAlarmasGithub()).toBeNull();
  });
});

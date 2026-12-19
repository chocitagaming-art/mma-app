import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { aIssues, consultas, leerAhora, leerAlarmasGithub, VIEJO_MS } from "@/lib/estado/github";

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
const AHORA = new Date("2026-12-19T21:00:00Z");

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
    expect(aIssues("mma-app", [crudo({ pull_request: { url: "x" } })])).toEqual([]);
  });
  it("throws on anything malformed: that is not «no alarms» (Codex, 19-dic)", () => {
    expect(() => aIssues("mma-app", { message: "API rate limit exceeded" })).toThrow(/no es una lista/);
    expect(() => aIssues("mma-app", [null])).toThrow(/no es un Issue/);
    expect(() => aIssues("mma-app", [crudo({ created_at: undefined })])).toThrow(/sin sus campos/);
    expect(() => aIssues("mma-app", [crudo({ labels: "monitor" })])).toThrow(/sin lista de etiquetas/);
  });
  it("a link outside our repo becomes the repo's Issue list", () => {
    expect(aIssues("mma-ingesta", [crudo({ html_url: "https://evil.example/x" })])[0].url).toBe(
      "https://github.com/chocitagaming-art/mma-ingesta/issues",
    );
    expect(aIssues("mma-app", [crudo()])[0].url).toBe("https://github.com/chocitagaming-art/mma-app/issues");
  });
});

describe("leerAhora", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks each repo for ALL the open ones and the closed of 35 days, with our User-Agent and 3 s", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const llamadas: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      llamadas.push([url, init]);
      return new Response(JSON.stringify(url.includes("mma-ingesta/issues?state=open") ? [crudo()] : []), { status: 200 });
    });
    const l = await leerAhora(AHORA);
    expect(l).toEqual({ leidoEn: "2026-12-19T21:00:00.000Z", issues: [expect.objectContaining({ number: 171 })] });
    expect(llamadas.map(([u]) => u.replace("https://api.github.com/repos/chocitagaming-art/", ""))).toEqual([
      "mma-ingesta/issues?state=open&per_page=100",
      "mma-ingesta/issues?state=closed&since=2026-11-14T21:00:00.000Z&sort=updated&direction=desc&per_page=100",
      "mma-app/issues?state=open&per_page=100",
      "mma-app/issues?state=closed&since=2026-11-14T21:00:00.000Z&sort=updated&direction=desc&per_page=100",
    ]);
    expect((llamadas[0][1].headers as Record<string, string>)["user-agent"]).toBe("MMAStatusBot/1.0 (+https://mmastatus.app)");
    expect(timeout).toHaveBeenCalledTimes(4);
    expect(timeout.mock.calls.every(([ms]) => ms === 3000)).toBe(true);
    expect(consultas(AHORA)).toHaveLength(2);
    timeout.mockRestore();
  });
});

describe("leerAlarmasGithub", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("github_no_contesta: a 403 of the limit, a time-out or a network error → null, never an empty list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    expect(await leerAlarmasGithub()).toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    expect(await leerAlarmasGithub()).toBeNull();
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("mma-app") ? Promise.reject(new TypeError("fetch failed")) : new Response("[]", { status: 200 }),
    );
    expect(await leerAlarmasGithub()).toBeNull();
  });

  it("🪤 a cached answer older than 25 min (failed revalidations) is NOT «ninguna»: null (Codex, 19-dic)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const leida = (minutos: number) => async () => ({ leidoEn: new Date(AHORA.getTime() - minutos * 60_000).toISOString(), issues: [] });
    expect(await leerAlarmasGithub(AHORA, leida(10))).toEqual([]);
    expect(await leerAlarmasGithub(AHORA, leida(VIEJO_MS / 60_000))).toEqual([]);
    expect(await leerAlarmasGithub(AHORA, leida(26))).toBeNull();
    expect(await leerAlarmasGithub(AHORA, async () => ({ leidoEn: "no es una fecha", issues: [] }))).toBeNull();
  });
});

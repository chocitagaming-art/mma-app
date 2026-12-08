import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Codex, review 2 of 8-dic-2026, finding 2: on a Saturday night a failing or
// timed-out read of the record per round rejected the page's Promise.all and
// took /fights/[id] down, live film included. Only the fight itself
// (getFightDetail) may stop the page; every other read there degrades.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));

import { sql } from "@/lib/db";
import { getFightRoundStatsOrEmpty } from "@/lib/queries/fights";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
});

const page = readFileSync(fileURLToPath(new URL("../app/fights/[id]/page.tsx", import.meta.url)), "utf8");
const body = page.slice(page.indexOf("export default async function FightDetailPage"));
const start = body.indexOf("await Promise.all([");
const firstAll = body.slice(start, body.indexOf("]);", start));
// The readers the page awaits together: `name(` at the start of each entry.
const readers = [...firstAll.matchAll(/^\s{6}(\w+)\(/gm)].map((m) => m[1]);

// Each of these catches its own failure (tested beside its query) and returns
// an empty value, so the page keeps drawing with what did arrive.
const DEGRADING = new Set([
  "getFightRoundStatsOrEmpty",
  "getSkillRadarEntries",
  "getFightSampleSeries",
  "getFightGripStats",
  "getFightForecastRows",
  "getRankings", // with its .catch(() => null) right there
]);

describe("/fights/[id]: a failing record per round never takes the page down", () => {
  it("getFightRoundStatsOrEmpty: a failure is logged and is an empty record", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValue(new Error("statement timeout"));
    await expect(getFightRoundStatsOrEmpty(22143)).resolves.toEqual([]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("getFightRoundStatsOrEmpty: with the rows, the same record as before", async () => {
    sqlMock.mockResolvedValue([
      { fighter_id: 1, round: 1, sig_strikes_landed: 5, sig_strikes_attempted: 9, control_time_seconds: null },
    ] as never);
    const acta = await getFightRoundStatsOrEmpty(22143);
    expect(acta).toHaveLength(1);
    expect(acta[0]).toMatchObject({ fighterId: 1, round: 1, sigStrikesLanded: 5, controlTimeSeconds: null });
  });

  it("the page found its Promise.all (guard for the parse above)", () => {
    expect(readers[0]).toBe("getFightDetail");
    expect(readers.length).toBeGreaterThanOrEqual(7);
  });

  it("the page reads the record per round through the degrading reader", () => {
    expect(readers).toContain("getFightRoundStatsOrEmpty");
    expect(body).not.toMatch(/\bgetFightRoundStats\(/);
  });

  it("every read in that Promise.all but getFightDetail degrades instead of throwing", () => {
    const risky = readers.slice(1).filter((name) => !DEGRADING.has(name));
    expect(risky).toEqual([]);
  });

  it("getRankings keeps its catch in the page", () => {
    expect(firstAll).toMatch(/getRankings\(\)\.catch\(\(\) => null\)/);
  });
});

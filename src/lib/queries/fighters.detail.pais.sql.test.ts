import { beforeEach, describe, expect, it, vi } from "vitest";

// banderas (the owner, 6-dic, banderas.html §3.4): the fighter page shows the
// rival's flag and country in «Última pelea» and in the history. The history
// queries did not bring the rival's nationality; now both do: the UFC one from
// the rival's row in `fighters`, the ESPN one from the linked fighter (when
// opponent_fighter_id points at one). Same technique as espn-history.sql.test.ts:
// `sql()` answers by the TEXT of the query, so a query that does not ask for the
// column gets nothing back.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighterDetail } from "@/lib/queries/fighters";

const sqlMock = vi.mocked(sql);

const DANIYALBEKOV = 9161;

beforeEach(() => {
  sqlMock.mockReset();
  sqlMock.mockImplementation(((query: string) => {
    if (/from fighters f\s+where f\.id = \$1/.test(query)) {
      return Promise.resolve([{ id: DANIYALBEKOV, name: "Anvarbek Daniyalbekov", wins: 15, losses: 1, draws: 0, ufc_fight_count: "1" }]);
    }
    if (/from fights fi\s+left join events e/.test(query) && /as opponent_name/.test(query)) {
      const asked = /as opponent_nationality/.test(query);
      return Promise.resolve([
        {
          fight_id: 22143,
          event_id: 1105,
          event_name: "UFC Fight Night: Adesanya vs. Kopylov",
          event_date: "2026-12-05",
          opponent_id: 7001,
          opponent_name: "Robert Bryczek",
          opponent_headshot: null,
          ...(asked ? { opponent_nationality: "Poland" } : {}),
          corner: "red",
          result: "win",
          method: "Decision - Unanimous",
          end_round: 3,
          end_time: "5:00",
          weight_class: "Middleweight",
          video_url: null,
          is_title_fight: false,
          event_tier: null,
          fight_status: null,
        },
      ]);
    }
    if (/from fight_history_espn h/.test(query)) {
      const asked = /as opponent_nationality/.test(query) && /from fighters o where o\.id = h\.opponent_fighter_id/.test(query);
      return Promise.resolve([
        {
          id: 90001,
          promotion: "ACA",
          event_name: "ACA 150",
          event_date: "2025-01-01",
          opponent_name: "Ivan Ivanov",
          opponent_fighter_id: 7002,
          ...(asked ? { opponent_nationality: "Russia" } : {}),
          result: "win",
          method: "KO/TKO",
          end_round: 1,
          end_time: "2:00",
          is_title_fight: false,
        },
      ]);
    }
    return Promise.resolve([]);
  }) as never);
});

describe("getFighterDetail: the rival's country in the history", () => {
  it("UFC rows bring the rival's nationality", async () => {
    const detail = await getFighterDetail(DANIYALBEKOV);
    expect(detail?.history[0]?.opponentNationality).toBe("Poland");
  });

  it("ESPN rows bring the linked rival's nationality", async () => {
    const detail = await getFighterDetail(DANIYALBEKOV);
    expect(detail?.espnHistory?.[0]?.opponentNationality ?? null).toBe("Russia");
  });
});

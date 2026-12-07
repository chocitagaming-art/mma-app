import { NextResponse } from "next/server";

import { getFighters } from "@/lib/queries/fighters";
import { getRankings } from "@/lib/queries/rankings";
import { rosterRankings, rosterTitles } from "@/lib/roster-rankings";
import { parseRosterParams, ROSTER_PAGE_SIZE } from "@/lib/roster-view";
import type { FighterCardData } from "@/lib/types";

// luchadores-a (7-dic-2026): one page of the /fighters list as JSON, for its
// «Cargar 24 más» (roster-list.tsx). The SAME list as the page: same params,
// same order, and in the default view without the champions (they have their
// own band). Each item carries what its card paints: the grey plate «#3 ·
// Gallo» (ranking) or the champion's division for «Campeón · Gallo» (title).
//
// Cached at the CDN, but SHORT: /fighters renders page 1 uncached, and a page N
// cached in another order (after a fight night: new champion, new ranks) would
// append a fighter twice or put a new champion in the band AND the list. A
// minute at most. No rate limit on purpose: it runs the very query of
// /fighters?page=N, which has none either (a reader clicking «Cargar 24 más»
// 6 times in 10 s must not get a 429).
//
// Codex's review (7-dic-2026): with OFFSET, two pages asked at different
// moments can repeat or skip somebody whatever the cache (it only stretches the
// window to two minutes). The client drops a repeat (freshItems, roster-list);
// a skip after a ranking change is the price of OFFSET, and taking the cache
// off would cost a Neon query per click without closing it. A cursor
// (keyset) page would.
const OK_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=60";

export const runtime = "nodejs";

export type RosterItem = {
  fighter: FighterCardData;
  ranking: { rank: number; division: string } | null;
  title: string | null;
};

export type RosterPageResponse = {
  items: RosterItem[];
  page: number;
  totalPages: number;
  total: number;
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { page, filters, bandView } = parseRosterParams(searchParams);
    const [result, rankings] = await Promise.all([
      getFighters({
        page,
        pageSize: ROSTER_PAGE_SIZE,
        query: filters.q,
        weightClass: filters.weightClass,
        stance: filters.stance,
        nationality: filters.nationality,
        sort: filters.sort,
        champions: bandView ? "exclude" : undefined,
      }),
      getRankings(),
    ]);
    const ranks = rosterRankings(rankings.divisions);
    const titles = rosterTitles(rankings.divisions);

    // getFighters clamps a page past the end to the last one: «Cargar más»
    // would append it twice. Past the end there is nothing.
    const items: RosterItem[] =
      result.page === page
        ? result.fighters.map((fighter) => ({
            fighter,
            ranking: ranks.get(fighter.id) ?? null,
            title: titles.get(fighter.id) ?? null,
          }))
        : [];

    const body: RosterPageResponse = { items, page, totalPages: result.totalPages, total: result.total };
    return NextResponse.json(body, { headers: { "Cache-Control": OK_CACHE_CONTROL } });
  } catch (error) {
    console.error("[api/fighters/roster] página fallida", error);
    return NextResponse.json({ error: "No se pudieron cargar más luchadores." }, { status: 500 });
  }
}

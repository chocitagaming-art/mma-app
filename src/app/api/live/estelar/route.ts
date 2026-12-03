import { NextResponse } from "next/server";

import { construirEstelar } from "@/lib/footer-estelar";
import { getNextEventHero } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";

// h-9 (owner, 3-dic-2026): the main event for the footer's TV caption
// (footer-estelar.tsx). A route of its own on purpose, NOT more fields in
// /api/live/now: that one is polled by the header on every page and has no use
// for the fighters. This one is asked only by the footer, once, when it gets
// near (footer-show-lazy.tsx → footer-show.tsx).
//
// Read-only and cheap: it reuses the home's cached queries (getNextEventHero,
// 30 min; getFightDetail, 60 s, NOT raised) and the CDN keeps the answer 5 min.
// No personal data: names, records, flags and the face photo's URL.
export const runtime = "nodejs";
// Never pre-rendered at build time (it would query the database then).
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const hero = await getNextEventHero();
    const fightId = hero?.mainEvent?.fightId ?? null;
    // The odds and the rounds are extras: without them the caption still goes.
    const fight = fightId != null ? await getFightDetail(fightId).catch(() => null) : null;
    return NextResponse.json(
      { estelar: construirEstelar(hero, fight) },
      { headers: { "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch {
    // Database down: the footer keeps its right side empty, as before h-9.
    return NextResponse.json({ estelar: null }, { status: 503, headers: { "cache-control": "no-store, max-age=0" } });
  }
}

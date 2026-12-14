import { TickerShorts } from "@/components/broadcast/ticker-shorts";
import type { UfcShortsList } from "@/lib/ufc-shorts";

// [c-t6] The ticker's «▶ Shorts» slot, shared by the three pages that carry
// it: the home, the fighter page and /en-vivo (it was written twice). A server
// component: each page starts getUfcShorts() (never throws, cached 30 min)
// BEFORE its own queries and passes the promise down, inside a
// <Suspense fallback={null}>, so YouTube never holds the page back.
// shorts-slot.test.ts pins it and the three call sites.

/**
 * The ticker's «▶ Shorts»: it waits for YouTube on its own, inside a Suspense.
 * `coversPlayers`: the open monitor falls over a player of the page (only
 * /en-vivo), so it takes the automatic one away while open (ticker-shorts.tsx).
 */
export async function ShortsSlot({
  shorts,
  coversPlayers = false,
}: {
  shorts: Promise<UfcShortsList>;
  coversPlayers?: boolean;
}) {
  const list = await shorts;
  return (
    <TickerShorts
      shorts={list.shorts.slice(0, 8).map(({ id, title, thumbnail }) => ({ id, title, thumbnail }))}
      coversPlayers={coversPlayers}
    />
  );
}

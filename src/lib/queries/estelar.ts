import { splitPercents } from "@/components/broadcast/split-bar";
import { countryNameEs, nationalityToCountryCode } from "@/lib/flags";
import { formatRecord, formatWeightClass } from "@/lib/format";
import { partirNombre, puestoLabel, type Estelar, type EstelarEsquina } from "@/lib/footer-estelar";
import { hasBackdrop, localHeadshot, localHeadshotOverride } from "@/lib/local-headshots";
import { marketFavorite } from "@/lib/odds";
import { getNextEventHero } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";
import type { FightDetail, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// h-9: the footer's main-event caption, built on the server from the home's own
// cached queries (lib/footer-estelar.ts has the shape and the footer's side).

function esquina(f: NextEventHeroFighter): EstelarEsquina | null {
  if (f.id == null) return null;
  return {
    id: f.id,
    nombre: f.name,
    apellido: partirNombre(f.name).apellido,
    pais: countryNameEs(f.nationality),
    bandera: nationalityToCountryCode(f.nationality),
    record: formatRecord(f.wins, f.losses, f.draws),
    puesto: puestoLabel(f.rank),
    // Same order as FighterHeadshot: curated override > database > curated fallback.
    foto: localHeadshotOverride(f.name) ?? f.headshotUrl ?? localHeadshot(f.name),
    fondo: hasBackdrop(f.name, f.headshotUrl),
  };
}

/**
 * The caption from the home's own data: the next event's main event
 * (getNextEventHero: lowest bout_order not cancelled) and its detail (odds and
 * rounds; null is fine). Null when there is nothing to show: no card, no main
 * event, or a rival still to be named («Rivales por anunciar»).
 */
export function construirEstelar(hero: NextEventHero | null, fight: FightDetail | null): Estelar | null {
  const main = hero?.mainEvent ?? null;
  if (!hero || !main) return null;
  const roja = esquina(main.red);
  const azul = esquina(main.blue);
  if (!roja || !azul) return null;
  const market = fight ? marketFavorite(fight.oddsRed, fight.oddsBlue) : null;
  const pct = market ? splitPercents(market.redImplied) : null;
  return {
    eventId: hero.id,
    fightId: main.fightId,
    division: main.weightClass ? formatWeightClass(main.weightClass) : null,
    asaltos: fight?.scheduledRounds ?? null,
    roja,
    azul,
    casas: pct ? { roja: pct.red, azul: pct.blue } : null,
  };
}

/**
 * For /api/live/estelar. getNextEventHero is cached 30 min and getFightDetail
 * 60 s (NOT raised: it is where each result shows on fight night). The odds and
 * the rounds are extras: if the fight's detail fails, the caption still goes.
 * Throws only if the main query does (the route answers 503).
 */
export async function getEstelarDelPie(): Promise<Estelar | null> {
  const hero = await getNextEventHero();
  const fightId = hero?.mainEvent?.fightId ?? null;
  const fight = fightId != null ? await getFightDetail(fightId).catch(() => null) : null;
  return construirEstelar(hero, fight);
}

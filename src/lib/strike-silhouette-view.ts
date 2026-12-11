import { formatCount } from "@/lib/format";
import type { HeadSeg } from "@/lib/headline-segs";
import type { FighterStrikeBreakdown, FighterStrikeProfile } from "@/lib/types";

// «Silueta de golpes» on the fighter page (d-13, final/ficha.html §5): what the
// band WRITES and draws from the strike breakdown. Pure, so the rules have
// tests (strike-silhouette-view.test.ts). Nothing here is invented: every
// figure is a count from fight_stats or a share of it, and a side with no
// strike returns null so the page draws «sin datos», never a row of zeros.

export type SilZoneKey = "head" | "body" | "leg";
export type SilPositionKey = "distance" | "clinch" | "ground";

const NBSP = " ";

/** «58 %», with a no-break space so the sign never wraps alone. */
export const pct = (value: number) => `${value}${NBSP}%`;

export const SIL_ZONES: { key: SilZoneKey; label: string; to: string }[] = [
  { key: "head", label: "Cabeza", to: "a la cabeza" },
  { key: "body", label: "Cuerpo", to: "al cuerpo" },
  { key: "leg", label: "Pierna", to: "a las piernas" },
];

const SIL_POSITIONS: { key: SilPositionKey; label: string }[] = [
  { key: "distance", label: "Distancia" },
  { key: "clinch", label: "Clinch" },
  { key: "ground", label: "Suelo" },
];

type Shares = Record<SilZoneKey, number>;

/**
 * Whole percentages of the landed strikes per zone, summing to exactly 100
 * (largest remainder: plain rounding gives 99 for thirds and 101 for
 * 12,5/12,5/75). Ties in the remainder go to the zone order. Nothing landed → null.
 */
export function zoneShares(data: FighterStrikeBreakdown): Shares | null {
  const total = data.head.landed + data.body.landed + data.leg.landed;
  if (total <= 0) return null;
  const raw = SIL_ZONES.map(({ key }, index) => {
    const exact = (data[key].landed / total) * 100;
    return { key, index, floor: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let missing = 100 - raw.reduce((sum, zone) => sum + zone.floor, 0);
  const byRest = [...raw].sort((a, b) => b.rest - a.rest || a.index - b.index);
  const shares = { head: 0, body: 0, leg: 0 } as Shares;
  for (const zone of raw) shares[zone.key] = zone.floor;
  for (const zone of byRest) {
    if (missing <= 0) break;
    shares[zone.key] += 1;
    missing -= 1;
  }
  return shares;
}

export type SilZone = {
  key: SilZoneKey;
  label: string;
  landed: number;
  share: number;
  /** 0.3–1, relative to the biggest zone (the mock-up's tint). */
  opacity: number;
};

export type SilPosition = {
  key: SilPositionKey;
  label: string;
  landed: number;
  attempted: number;
  /** Whole percent landed/attempted; null when never tried (not «0 %»). */
  accuracy: number | null;
};

export type SilSide = {
  /** Significant strikes landed (head + body + leg). */
  total: number;
  /** null when nothing landed: the figure is not drawn. */
  zones: SilZone[] | null;
  positions: SilPosition[];
};

/** One column of the band (what he lands, or what he receives). No strike at all → null. */
export function silhouetteSide(data: FighterStrikeBreakdown): SilSide | null {
  const any = [...SIL_ZONES, ...SIL_POSITIONS].some(({ key }) => data[key].landed > 0 || data[key].attempted > 0);
  if (!any) return null;
  const shares = zoneShares(data);
  const max = shares ? Math.max(shares.head, shares.body, shares.leg) : 0;
  return {
    total: data.head.landed + data.body.landed + data.leg.landed,
    zones: shares
      ? SIL_ZONES.map(({ key, label }) => ({
          key,
          label,
          landed: data[key].landed,
          share: shares[key],
          opacity: Math.round((0.3 + (0.7 * shares[key]) / max) * 100) / 100,
        }))
      : null,
    positions: SIL_POSITIONS.map(({ key, label }) => {
      const { landed, attempted } = data[key];
      return {
        key,
        label,
        landed,
        attempted,
        accuracy: attempted > 0 ? Math.round((landed / attempted) * 100) : null,
      };
    }),
  };
}

/** The figure's accessible name: «Golpes que lanza: cabeza 49 %, cuerpo 21 %, pierna 30 %». */
export function silhouetteFigureLabel(zones: SilZone[], kind: "offense" | "defense"): string {
  const parts = zones.map((zone) => `${zone.label.toLowerCase()} ${pct(zone.share)}`).join(", ");
  return `${kind === "offense" ? "Golpes que lanza" : "Golpes que recibe"}: ${parts}`;
}

export type SilHeadline = {
  figure: string;
  text: string;
  /** The lede as plain text (the same words as smallSegs). */
  small: string;
  /** d-7 «A + C» (D7): the side the figure is from. «lanza» = what he lands
   *  (his corner, red); «recibe» = what he receives (the rivals', blue). */
  side: "lanza" | "recibe";
  /** The zone(s) the headline speaks of (two when tied at the top). */
  lead: SilZoneKey[];
  /** The lede in pieces: his figure in red (key), the rivals' in blue. Plain
   *  text when it does not set one side against the other. */
  smallSegs: HeadSeg[];
};

const landedTotal = (data: FighterStrikeBreakdown) => data.head.landed + data.body.landed + data.leg.landed;

/** Strikes thrown: the zones' attempts, or the positions' when the zones carry none. */
function attemptedTotal(data: FighterStrikeBreakdown): number {
  const zones = data.head.attempted + data.body.attempted + data.leg.attempted;
  const positions = data.distance.attempted + data.clinch.attempted + data.ground.attempted;
  return Math.max(zones, positions);
}

/**
 * The side with nothing landed. With no attempt either there is no data; with
 * attempts the column below draws «conecta 0 de N», so the headline says the
 * same thing instead of «no hay datos».
 */
function missedClause(data: FighterStrikeBreakdown, kind: "offense" | "defense"): string {
  const attempted = attemptedTotal(data);
  if (attempted <= 0) return kind === "offense" ? "no hay datos de los que conecta" : "no hay datos de los que recibe";
  if (kind === "offense") {
    return attempted === 1 ? "no conecta el único que lanza" : `no conecta ninguno de los ${formatCount(attempted)} que lanza`;
  }
  return attempted === 1
    ? "no le conectan el único que le lanzan"
    : `no le conectan ninguno de los ${formatCount(attempted)} que le lanzan`;
}

// Below this gap (in points) the two splits read as the same one.
const SAME_SPLIT = 5;

/**
 * The band's headline: the zone share that stands out most on either side
 * (what he receives wins a tie), and in <small> the zone where what he hands
 * out differs most from what he takes. A side without data is said, never
 * filled in. No strike on either side → null.
 */
export function silhouetteHeadline(profile: FighterStrikeProfile): SilHeadline | null {
  const o = zoneShares(profile.offense);
  const d = zoneShares(profile.defense);
  if (!o && !d) return null;

  const top = (shares: Shares) => Math.max(shares.head, shares.body, shares.leg);
  const useDefense = d !== null && (o === null || top(d) >= top(o));
  const shares = (useDefense ? d : o)!;
  const best = top(shares);
  const leaders = SIL_ZONES.filter(({ key }) => shares[key] === best);
  const where = leaders.length > 1 ? `${leaders[0].to} y otro tanto ${leaders[1].to}` : leaders[0].to;
  const text = `${useDefense ? "de lo que le conectan" : "de lo que conecta"} va ${where}`;

  let smallSegs: HeadSeg[];
  if (o && d) {
    const gaps = SIL_ZONES.map((zone, index) => ({ ...zone, index, gap: o[zone.key] - d[zone.key] }));
    // Biggest gap first; on a tie, the zone where he hands out more, then the zone order.
    gaps.sort(
      (a, b) =>
        Math.abs(b.gap) - Math.abs(a.gap) || Number(b.gap > 0) - Number(a.gap > 0) || a.index - b.index,
    );
    const g = gaps[0];
    smallSegs =
      Math.abs(g.gap) < SAME_SPLIT
        ? [`Reparte casi igual que recibe: ${pct(o.head)} a la cabeza, ${pct(o.body)} al cuerpo y ${pct(o.leg)} a las piernas.`]
        : [
            `Reparte ${g.gap > 0 ? "más" : "menos"} ${g.to}: `,
            { b: pct(o[g.key]), tone: "key" },
            " de lo que conecta, frente al ",
            { b: pct(d[g.key]), tone: "blue" },
            " de lo que recibe.",
          ];
  } else if (o) {
    smallSegs = [
      `De ${formatCount(landedTotal(profile.offense))} golpes significativos conectados; ${missedClause(profile.defense, "defense")}.`,
    ];
  } else {
    smallSegs = [
      `De ${formatCount(landedTotal(profile.defense))} golpes significativos recibidos; ${missedClause(profile.offense, "offense")}.`,
    ];
  }
  const small = smallSegs.map((seg) => (typeof seg === "string" ? seg : seg.b)).join("");

  return {
    figure: pct(best),
    text,
    small,
    side: useDefense ? "recibe" : "lanza",
    lead: leaders.map(({ key }) => key),
    smallSegs,
  };
}

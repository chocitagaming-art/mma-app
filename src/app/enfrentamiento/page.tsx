import type { Metadata } from "next";

import { MatchupClient } from "@/components/matchup-client";
import { matchupStarters } from "@/lib/matchup-starters";
import {
  getFighterComparisonDetail,
  getFighterSearchResultById,
  getHomeStats,
} from "@/lib/queries/fighters";
import { getLastFive } from "@/lib/queries/fight-last-five";
import { getStarterCard } from "@/lib/queries/starter-bouts";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { buildFightRadar } from "@/lib/skill-radar";
import type { FighterSearchResult } from "@/lib/types";

import "../combate-marco.css";
import "./enfrentamiento.css";
import "@/app/pelea-silueta.css";

type EnfrentamientoPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = {
  title: "Comparador de luchadores UFC y predicción",
  description:
    "Elige dos luchadores de la UFC y compáralos lado a lado: récord, físico, golpeo y grappling. Después, la predicción del modelo con la probabilidad de cada uno.",
  alternates: { canonical: "/enfrentamiento" },
};

function getSingleValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function EnfrentamientoPage({
  searchParams,
}: EnfrentamientoPageProps) {
  const params = await searchParams;
  const redId = Number(getSingleValue(params.red) || "0");
  const blueId = Number(getSingleValue(params.blue) || "0");

  // Both ids present and different → load the full comparison (records, physique,
  // aggregate stats, direct matchups). fighterA maps to RED, fighterB maps to BLUE.
  // pc-orden · slot 7 (owner, option A, 8-dic-2026): the skill radar comes to
  // /enfrentamiento too, from the same percentiles as the fight page (24 h
  // cache, never throws). Read in parallel with the comparison.
  const pair = redId > 0 && blueId > 0 && redId !== blueId;
  // [d-19] Slot 1's «Últimas 5»: today's comparison, so no date cut (only
  // fights already fought). Never throws: a failed read is no row.
  const [comparison, radarEntries, lastFive] = pair
    ? await Promise.all([
        getFighterComparisonDetail(redId, blueId),
        getSkillRadarEntries(),
        getLastFive({ redId, blueId, before: null, excludeFightId: null }),
      ])
    : [null, [], null];
  const radar = comparison ? buildFightRadar(radarEntries, comparison.fighterA.id, comparison.fighterB.id) : null;

  // If only one corner is present in the URL, preload just that fighter so the
  // combobox stays filled while the user picks the other corner.
  // enf-3: the empty state's figure and its three real bouts, both cached. If
  // either read fails, that piece is simply not drawn.
  const [soloRed, soloBlue, stats, starterCard] = comparison
    ? [null, null, null, null]
    : await Promise.all([
        redId > 0 ? getFighterSearchResultById(redId) : Promise.resolve(null),
        blueId > 0 ? getFighterSearchResultById(blueId) : Promise.resolve(null),
        getHomeStats().catch(() => null),
        getStarterCard().catch(() => null),
      ]);

  const initialRedFighter: FighterSearchResult | null = comparison
    ? {
        id: comparison.fighterA.id,
        name: comparison.fighterA.name,
        headshotUrl: comparison.fighterA.headshotUrl,
        nationality: comparison.fighterA.nationality,
      }
    : soloRed;

  const initialBlueFighter: FighterSearchResult | null = comparison
    ? {
        id: comparison.fighterB.id,
        name: comparison.fighterB.name,
        headshotUrl: comparison.fighterB.headshotUrl,
        nationality: comparison.fighterB.nationality,
      }
    : soloBlue;

  return (
    <MatchupClient
      initialRedFighter={initialRedFighter}
      initialBlueFighter={initialBlueFighter}
      comparison={comparison}
      radar={radar}
      lastFive={comparison ? lastFive : null}
      fighterCount={stats?.fighters ?? null}
      starters={matchupStarters(starterCard)}
    />
  );
}

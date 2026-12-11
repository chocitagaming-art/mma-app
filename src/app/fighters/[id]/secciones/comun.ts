import type { CSSProperties } from "react";

import { formatRecord } from "@/lib/format";
import type { getFighterDetail, getFighterUpcomingBouts } from "@/lib/queries/fighters";
import type { FighterHistoryItem } from "@/lib/types";

// d-7 (T0): what more than one section of the fighter page needs. page.tsx
// loads the data and puts the sections in order; each section in secciones/
// draws itself from the props it gets.

/** The fighter page's data, once it is known to exist. */
export type FichaDetail = NonNullable<Awaited<ReturnType<typeof getFighterDetail>>>;
export type FichaFighter = FichaDetail["fighter"];
export type FichaUpcomingBout = Awaited<ReturnType<typeof getFighterUpcomingBouts>>[number];

/** A CSS width for the bars (`--w`). */
export const widthVar = (value: string) => ({ "--w": value }) as CSSProperties;

/** The record labels the header and the history share. */
export function recordLabels(ufcRecord: FichaDetail["ufcRecord"], fullHistory: FighterHistoryItem[]) {
  const ufcRecordLabel = formatRecord(ufcRecord.wins, ufcRecord.losses, ufcRecord.draws);
  const ufcFights = ufcRecord.wins + ufcRecord.losses + ufcRecord.draws;
  const fightsLabel = `${fullHistory.length} ${fullHistory.length === 1 ? "pelea registrada" : "peleas registradas"}`;
  return { ufcRecordLabel, ufcFights, fightsLabel };
}

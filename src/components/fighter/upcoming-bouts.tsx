import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { PREMIUM_TILE } from "@/components/fighter/premium-tile";
import { PlateFace } from "@/components/plate-face";
import { formatDate, formatRecord } from "@/lib/format";
import type { FighterUpcomingBout } from "@/lib/types";
import { cn } from "@/lib/utils";

function BoutCard({
  bout,
  division,
}: {
  bout: FighterUpcomingBout;
  // División del luchador de la ficha: el rival comparte combate (y por tanto
  // género de división), así que sirve para su silueta de fallback.
  division?: string | null;
}) {
  // `bout.corner` is the corner of the page's fighter; the card is about his
  // rival, so the label and the plate say the rival's: the other one.
  const rivalIsRed = bout.corner === "blue";
  const opponentName = bout.opponentName ?? "Oponente por confirmar";
  const record =
    bout.opponentWins != null &&
    bout.opponentLosses != null &&
    bout.opponentDraws != null
      ? formatRecord(bout.opponentWins, bout.opponentLosses, bout.opponentDraws)
      : null;

  const headshot = (
    <PlateFace
      name={opponentName}
      headshotUrl={bout.opponentHeadshotUrl}
      division={division}
      corner={rivalIsRed ? "red" : "blue"}
      className="[--h:64px]"
    />
  );

  return (
    <div className={cn(PREMIUM_TILE, "p-5")}>
      <div className="flex flex-wrap items-center gap-4">
        {/* s22: the system's corner plate (white on the corner's fill,
            5.5:1 and 6.1:1); the red tint on a gradient was 3.8-4.2:1. */}
        {/* on a phone, on its own line: beside the face the name had 80 px */}
        <span className="flex w-full shrink-0 sm:w-auto">
          <span className={rivalIsRed ? "plate plate--tally" : "plate plate--blue"}>
            Esquina {rivalIsRed ? "roja" : "azul"}
          </span>
        </span>

        {bout.opponentId ? (
          // The same link as his name, which is the one with words: this one is
          // for the mouse and the finger only (the face is decorative).
          <Link
            href={`/fighters/${bout.opponentId}`}
            aria-hidden="true"
            tabIndex={-1}
            className="shrink-0 transition-opacity hover:opacity-80"
          >
            {headshot}
          </Link>
        ) : (
          headshot
        )}

        <div className="min-w-0 flex-1">
          <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-muted-foreground">
            Próximo rival
          </p>
          {bout.opponentId ? (
            <Link
              href={`/fighters/${bout.opponentId}`}
              className="font-display text-xl font-bold uppercase leading-tight tracking-tight text-foreground transition-colors hover:text-primary"
            >
              {opponentName}
            </Link>
          ) : (
            <p className="font-display text-xl font-bold uppercase leading-tight tracking-tight text-foreground">
              {opponentName}
            </p>
          )}
          {record ? (
            <p className="tabular mt-0.5 font-mono text-sm text-muted-foreground">
              {record}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col items-start gap-1 sm:items-end sm:text-right">
          {bout.eventId ? (
            <Link
              href={`/eventos/${bout.eventId}`}
              className="inline-flex min-h-8 items-center font-display text-sm font-bold uppercase tracking-tight text-foreground transition-colors hover:text-primary"
            >
              {bout.eventName ?? "Evento por confirmar"}
            </Link>
          ) : (
            <span className="font-display text-sm font-bold uppercase tracking-tight text-foreground">
              {bout.eventName ?? "Evento por confirmar"}
            </span>
          )}
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="size-3.5" />
            {bout.when ?? formatDate(bout.eventDate)}
          </p>
        </div>
      </div>
    </div>
  );
}

export function UpcomingBouts({
  bouts,
  division,
}: {
  bouts: FighterUpcomingBout[];
  division?: string | null;
}) {
  return (
    <div className="grid gap-4">
      {bouts.map((bout) => (
        <BoutCard key={bout.fightId} bout={bout} division={division} />
      ))}
    </div>
  );
}

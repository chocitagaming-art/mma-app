import { splitEventName } from "@/lib/event-card";
import { formatCount } from "@/lib/format";
import { panelWhen } from "@/lib/home-hero";
import type { HomeStats, NextEventHero } from "@/lib/types";

// The four ways out of the 404 (glob-13, final/errores.html), with the site's
// real figures and the next velada. Any piece that is missing (no velada, a
// failed read) keeps the sentence the page always had.

export type Shortcut = { href: string; title: string; sub: string };

/** Without any data: what the page draws first, and what stays if the database fails. */
export const PLAIN_SHORTCUTS: readonly Shortcut[] = [
  { href: "/fighters", title: "Luchadores", sub: "Todas las fichas con su récord" },
  { href: "/eventos", title: "Eventos", sub: "Todas las veladas con su cartelera" },
  { href: "/ufc-hoy", title: "¿Hay UFC hoy?", sub: "La próxima velada y su horario" },
  { href: "/clasificacion", title: "Clasificación", sub: "Rankings por división y libra por libra" },
];

export function notFoundShortcuts(
  stats: Pick<HomeStats, "fighters" | "events"> | null,
  next: Pick<
    NextEventHero,
    "id" | "name" | "eventDate" | "startTime" | "prelimsTime" | "earlyPrelimsTime"
  > | null,
): readonly Shortcut[] {
  const [fighters, events, today, rankings] = PLAIN_SHORTCUTS;
  const day = next ? panelWhen(next)?.day : null;
  return [
    stats && stats.fighters > 0 ? { ...fighters, sub: `${formatCount(stats.fighters)} fichas con su récord` } : fighters,
    stats && stats.events > 0 ? { ...events, sub: `${formatCount(stats.events)} veladas con su cartelera` } : events,
    next
      ? {
          href: `/eventos/${next.id}`,
          title: "Próxima velada",
          // «Adesanya vs. Magomedov · sáb 5 dic»
          sub: [splitEventName(next.name).title, day ? day.charAt(0).toLowerCase() + day.slice(1) : null]
            .filter(Boolean)
            .join(" · "),
        }
      : today,
    rankings,
  ];
}

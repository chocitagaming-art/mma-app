import type { LivePageState } from "@/lib/live-view-types";

/** «1 combate» / «12 combates». */
export function combatesLabel(count: number): string {
  return `${count} ${count === 1 ? "combate" : "combates"}`;
}

/**
 * The card's Rótulo on /en-vivo (s22): «Cartelera · N combates» while nothing
 * is decided, «Resultados · N de M» after.
 */
export function cardHeading(view: { state: LivePageState; resolved: number; total: number }): {
  title: "Cartelera" | "Resultados";
  count: string;
} {
  if (view.resolved === 0) return { title: "Cartelera", count: combatesLabel(view.total) };
  return { title: "Resultados", count: `${view.resolved} de ${view.total}` };
}

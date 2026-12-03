import type { LivePageState } from "@/lib/live-view-types";

/** «1 combate» / «12 combates». */
export function combatesLabel(count: number): string {
  return `${count} ${count === 1 ? "combate" : "combates"}`;
}

/**
 * The card's Rótulo on /en-vivo (s22): «Cartelera · N combates» in the previa
 * (the mobile audit asked for it «en previa»), «Resultados · N de M» once the
 * night has begun. The first version keyed it on resolved === 0 only, so
 * «Cartelera» stayed during the whole first fight (reviewer, 3-dic).
 */
export function cardHeading(view: { state: LivePageState; resolved: number; total: number }): {
  title: "Cartelera" | "Resultados";
  count: string;
} {
  const beforeTheNight = view.state === "previa" || view.state === "sin";
  if (beforeTheNight && view.resolved === 0) return { title: "Cartelera", count: combatesLabel(view.total) };
  return { title: "Resultados", count: `${view.resolved} de ${view.total}` };
}

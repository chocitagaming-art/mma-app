import { EARLY_PRELIMS_NAME } from "@/lib/event-sections";

// Dónde ver UFC en España (S2-F). Config ESTÁTICA es-ES, investigada el
// 11-jul-2026 (Eurosport, La Jaula MMA, MMA Magazine, HBO Max) y no comprobada
// desde entonces. Solo fuentes oficiales/legales.
//
// i9 (29-nov-2026): NO sabemos qué canal emite cada velada (la base no lo
// tiene: su `broadcast` lo adivina el scraper). Hasta esa fecha esto prometía
// «Todas las veladas de UFC en directo» en HBO Max y los «Early prelims en
// directo» en Fight Pass. Ahora cada opción dice lo que esa plataforma ha
// ofrecido, en español, y WATCH_OPTIONS_NOTE avisa de que hay que comprobarlo.
// La única regla por evento: nombrar las preliminares tempranas solo cuando el
// evento las tiene programadas.

/** The note under the options: what we know, and from when. */
export const WATCH_OPTIONS_NOTE =
  "Lo que cada plataforma ofrecía en julio de 2026: no sabemos cuál emite esta velada. Compruébalo en su web antes de pagar.";

export type WatchOption = {
  label: string;
  detail: string;
  url: string;
  kind: "free" | "paid";
};

export function buildWatchOptions({
  hasEarlyPrelims,
}: {
  hasEarlyPrelims: boolean;
}): WatchOption[] {
  const options: WatchOption[] = [
    {
      label: "YouTube de UFC",
      detail: hasEarlyPrelims
        ? `Resúmenes oficiales y, en algunas veladas, las ${EARLY_PRELIMS_NAME} en abierto.`
        : "Resúmenes y mejores momentos oficiales tras la velada.",
      url: "https://www.youtube.com/@UFC",
      kind: "free",
    },
    {
      label: "HBO Max",
      detail: "Ha emitido las veladas de la UFC con el Complemento Deportes; también bajo demanda al terminar.",
      url: "https://www.hbomax.com/es/es/sports/ufc",
      kind: "paid",
    },
    {
      label: "Eurosport 2",
      detail: "Una selección de veladas al año en TV de pago (Movistar+, Orange y otros operadores).",
      url: "https://www.eurosport.es/mma/ufc/",
      kind: "paid",
    },
    {
      label: "UFC Fight Pass",
      detail: `La biblioteca de combates de la UFC y, en algunas veladas, las ${EARLY_PRELIMS_NAME}.`,
      url: "https://ufcfightpass.com/",
      kind: "paid",
    },
  ];
  return options;
}

import { EARLY_PRELIMS_NAME } from "@/lib/event-sections";

// Dónde ver UFC en España (S2-F). Config ESTÁTICA es-ES, comprobada el
// 14-dic-2026 en las webs oficiales (ev-14):
// - HBO Max: ufc.com/news/how-watch-and-stream-ufc (7-dic) lists it for Spain,
//   main card and prelims of UFC 335; hbomax.com sells the «complemento Deportes».
// - Eurosport 2: eurosport.es, UFC 335 «en Eurosport 2, en televisión, y HBO Max»;
//   movistarplus.es/canales has the channel. Orange: NOT confirmed, so not named.
// - UFC Fight Pass: the same ufc.com page, «Early Prelims» for Spain.
// - YouTube: youtube.com/@UFC/videos. Nobody official says the early prelims are
//   free there in Spain, so it no longer says so.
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
  "Lo que cada plataforma ofrecía en diciembre de 2026: no sabemos cuál emite esta velada. Compruébalo en su web antes de pagar.";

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
      detail: "Careos, pesajes, ruedas de prensa, entrevistas y algunas peleas completas.",
      url: "https://www.youtube.com/@UFC",
      kind: "free",
    },
    {
      label: "HBO Max",
      detail: "Ha emitido las veladas de la UFC con el complemento Deportes; también bajo demanda al terminar.",
      url: "https://www.hbomax.com/es/es/sports/ufc",
      kind: "paid",
    },
    {
      label: "Eurosport 2",
      detail: "Ha emitido veladas de la UFC en la televisión de pago, como la UFC 335. Está en Movistar Plus+.",
      url: "https://www.eurosport.es/mma/ufc/",
      kind: "paid",
    },
    {
      label: "UFC Fight Pass",
      detail: hasEarlyPrelims
        ? `La biblioteca de combates de la UFC y, en algunas veladas, las ${EARLY_PRELIMS_NAME}.`
        : "La biblioteca de combates de la UFC.",
      url: "https://ufcfightpass.com/",
      kind: "paid",
    },
  ];
  return options;
}

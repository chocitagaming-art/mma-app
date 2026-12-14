import { Suspense } from "react";
import type { Metadata } from "next";

import { FavoritesStrip } from "@/components/home/favorites-strip";
import { HomeLiveSlot } from "@/components/home/home-live-slot";
import { HomeNewsSection } from "@/components/home/home-news-section";
import { LastEventSection, lastEventWinner } from "@/components/home/last-event-section";
import { P4PSection } from "@/components/home/p4p-section";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { markKeyword } from "@/components/broadcast/titular";
import { HomeHero } from "@/components/home/home-hero";
import { ResultsTicker } from "@/components/broadcast/results-ticker";
import { ShortsSlot } from "@/components/broadcast/shorts-slot";
import { coMainOf } from "@/lib/home-hero";
import { homeNightTicker } from "@/lib/home-night-ticker";
import { getFighterBody } from "@/lib/queries/event-form";
import { getEventDetail, getLastEventResults, getNextEventHero } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";
import { buildResultsTicker } from "@/lib/results-ticker";
import { getFeaturedFighters, getHomeStats } from "@/lib/queries/fighters";
import { formatCount } from "@/lib/format";
import { getRecentNews } from "@/lib/queries/news";
import { getUfcShorts } from "@/lib/ufc-shorts";

// «Resultados»: the main event winner's full-body photo between the headline
// and the box (portada-res). Its own file, not retransmision.css (the T6b's).
import "../portada-resultados.css";

// Home data (stats, destacados, noticias) cambia como mucho a diario, no en vivo.
// ISR: servir estático y revalidar cada 30 minutos en vez de consultar la BD en
// cada request (#33). Además existe POST /api/revalidate para forzar la
// revalidación bajo demanda. Las páginas que dependen de query params del
// usuario siguen dinámicas.
export const revalidate = 1800;

export const metadata: Metadata = {
  title: { absolute: "MMA STATUS · UFC: resultados en directo y predicciones" },
  description:
    "Sigue la UFC en español: resultados en directo, predicciones de cada combate, carteleras con hora de España y la ficha de cada luchador con sus estadísticas.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  // The ticker's shorts, started BEFORE the queries and not awaited here: the
  // promise goes down to the <Suspense> of the ticker's «▶ Shorts». On a warm cache (30 min) it has resolved by the time they
  // render; on a cold one, YouTube does not hold the rest of the home back.
  // getUfcShorts never throws.
  const shortsPromise = getUfcShorts();

  // Noticias recientes (12; HomeNewsSection escoge de ese conjunto sus 6 con
  // foto y las mezcla con 3 vídeos, R10). Con ISR la consulta solo corre al
  // revalidar, así que el coste es irrelevante (#68/#33).
  const [stats, featuredMen, featuredWomen, recentNews, nextEvent, lastEvent, night] =
    await Promise.all([
      getHomeStats(),
      getFeaturedFighters(6, "mens_pound_for_pound"),
      // El femenino NO tiene plan B: si su ranking no llega, devuelve [] y el
      // bloque se queda en el masculino, sin pestañas (fighters.list.ts).
      getFeaturedFighters(6, "womens_pound_for_pound"),
      getRecentNews(12),
      // FE1/FE10: próximo evento (Up Next) y resultados del último completado.
      getNextEventHero(),
      getLastEventResults(),
      // [n-18] With an event on, the ticker's lines of THIS night (as /en-vivo); null the rest
      // of the week. It never throws.
      homeNightTicker(),
    ]);

  // The hero's face-off: the main event's detail (odds, tape; cached 60 s,
  // getFightDetail) and the card for its co-main (getEventDetail, 60 s too).
  // And the body photos of the last event's main event winner (getFighterBody,
  // cached 1 h; null on a draw or a no contest), for «Resultados».
  const mainFightId = nextEvent?.mainEvent?.fightId ?? null;
  const lastWinner = lastEvent ? lastEventWinner(lastEvent) : null;
  const [mainFight, nextCard, lastWinnerBody] = await Promise.all([
    mainFightId != null ? getFightDetail(mainFightId) : Promise.resolve(null),
    nextEvent && mainFightId != null ? getEventDetail(nextEvent.id) : Promise.resolve(null),
    lastWinner?.id != null ? getFighterBody(lastWinner.id) : Promise.resolve(null),
  ]);
  // «Prueba con Israel Adesanya» (the mock-up's, that week's red corner): the
  // next main event's, or the first of the pound for pound without one.
  const star = nextEvent?.mainEvent?.red.id != null ? nextEvent.mainEvent.red : featuredMen.fighters[0];
  const suggestion = star?.id != null ? { id: star.id, name: star.name } : null;
  const coMain = nextCard && mainFightId != null ? coMainOf(nextCard.bouts, mainFightId) : null;
  // The night's card while it is on, else the last event's results. Without a recent event with
  // results the ticker still carries «▶ Shorts» (1.9: the home always had its shorts), under its
  // own label. Short («UFC Doha · 21 nov», final/v2/portada.html): the full name was cut at 768 px.
  const ticker = night ??
    buildResultsTicker(lastEvent, { short: true }) ?? { label: "Shorts de la UFC", detail: undefined, items: [] };

  // Formatted HERE, on the server, with the Spanish separator in every size
  // (2.892, not "2,892" from Vercel's en-US nor "2892" from es-ES by default).
  const statItems = [
    { value: formatCount(stats.fighters), label: "luchadores con ficha" },
    { value: formatCount(stats.fights), label: "peleas registradas" },
    { value: formatCount(stats.events), label: "eventos de la UFC" },
  ];

  return (
    // .no-watermark: the home goes without the avatar watermark of body::after
    // (globals.css); every other page keeps it.
    <div className="no-watermark pb-16">
      {/* [portada] 6-dic-2026: no live banner here any more (the old pink one,
          deleted: owner's option 2 of directo-5-portada-movil.html). On
          fight night the bar's «En directo», this ticker and the hero's «Ver en
          directo» say it; the header draws no strip on the home
          (lib/cabecera-fundida.ts). e2e/portada-directo.spec.ts pins it. */}

      {/* The results ticker (cinta, retransmision.css §8) with «▶ Shorts»
          (decision 1 of 27-nov): it replaces the short next to the headline,
          at every width. Same data as the fighter page's (getLastEventResults),
          except on the night of an event: then, /en-vivo's (homeNightTicker). */}
      <ResultsTicker
        label={ticker.label}
        detail={ticker.detail}
        items={ticker.items}
        live={night?.live ?? false}
        slot={
          <Suspense fallback={null}>
            <ShortsSlot shorts={shortsPromise} />
          </Suspense>
        }
      />

      {/* The blocks in the order of final/v2/portada.html, each marked with
          data-home-section (e2e/portada-orden.spec.ts pins the order on a
          desktop and on a phone): the C header, Resultados, the database band,
          Tus favoritos, Noticias with Vídeos, Libra por libra. The wrappers are
          plain blocks: no box, margin or class of their own. */}

      {/* The hero «Cabecera C» (tanda 5, final/v2/portada.html §1-2): the next
          main event's face-off, ONCE, over the arena, always dark, with its
          tape and co-main underneath. components/home/home-hero.tsx. */}
      <div data-home-section="cabecera">
        <HomeHero event={nextEvent} fight={mainFight} coMain={coMain} />
      </div>

      {/* Acaba de pasar (FE10, v2 §3): resultados del último evento completado,
          justo bajo el hero. */}
      {/* d-1: on fight night the card's live broadcast stays HERE, under the
          hero, as before; UFC TV went down to «Vídeos» (after the news).
          Same slot, same plan (cached per request): only one of the two
          placements paints. In <Suspense> for the same reason as below. */}
      <Suspense fallback={null}>
        <HomeLiveSlot nextEvent={nextEvent} placement="top" />
      </Suspense>

      <div data-home-section="resultados">
        {lastEvent && lastEvent.bouts.length > 0 ? (
          <LastEventSection event={lastEvent} winnerBody={lastWinnerBody} />
        ) : null}
      </div>

      {/* La base de datos (final/v2/portada.html §4; decision 6 of 27-nov):
          a cage band whose headline says the figure, «17.914 registros de
          estadísticas detrás de cada predicción», in the red of «entonación»
          B (Titular: the <b> is the key figure), and the other three counts
          as a scoreboard. Formatted on the server with the Spanish separator. */}
      <div data-home-section="cifras">
        <JaulaBand className="hdb" labelledBy="db-t">
          <h2 className="titular" id="db-t" data-cifras="">
            <b>{formatCount(stats.fightStats)}</b> registros de estadísticas detrás de cada{" "}
            {/* «Titulares» option 2 (owner, 2-dic-2026): the key word in red too. */}
            {markKeyword("predicción", { re: /predicción/ })}
          </h2>
          <div className="score">
            {statItems.map((stat) => (
              <div className="score__c" key={stat.label}>
                <span className="num num-l">{stat.value}</span>
                <p>{stat.label}</p>
              </div>
            ))}
          </div>
        </JaulaBand>
      </div>

      {/* Tus favoritos (isla client): los del navegador o, sin ninguno, la
          línea que explica la estrella (portada-4); no toca el ISR/caché de
          datos de la home. */}
      <div data-home-section="favoritos">
        <FavoritesStrip suggestion={suggestion} />
      </div>

      {/* Noticias y vídeos (R10, v2 §6): 6 noticias + 3 vídeos mezclados y, al
          final, «Vídeos»: el hueco de directos (UFC TV, o el directo de la
          velada). It used to sit between the hero and Resultados; v2 §6 put
          it down here, after the news. The order and the 'off' switch live in
          components/home/home-live-slot.tsx.
          🪤 EN <Suspense> Y FUERA DEL Promise.all: pregunta a YouTube (con 3 s
          de tope y caché de 120 s), y si YouTube va lento el resto de la
          portada no puede quedarse esperándole. El fallback es null: mientras
          llega, no hay nada, que es lo que habría si no hubiera vídeo. Down
          here, when it streams in it only pushes Libra por libra, far below
          the first screen. */}
      <div data-home-section="noticias">
        <HomeNewsSection
          articles={recentNews}
          videoSlot={
            <Suspense fallback={null}>
              <HomeLiveSlot nextEvent={nextEvent} placement="videos" />
            </Suspense>
          }
        />
      </div>

      {/* Mejores libra por libra (v2 §7, the last block) */}
      <div data-home-section="libra-por-libra">
      {/* d-3: cage band with tabs and rows (components/home/p4p-section.tsx) */}
        <P4PSection men={featuredMen} women={featuredWomen} />
      </div>
    </div>
  );
}

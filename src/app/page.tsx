import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";

import { FavoritesStrip } from "@/components/home/favorites-strip";
import { FighterCard } from "@/components/fighter-card";
import { HomeLiveSlot } from "@/components/home/home-live-slot";
import { HomeNewsSection } from "@/components/home/home-news-section";
import { LastEventSection } from "@/components/home/last-event-section";
import { P4PTabs } from "@/components/home/p4p-tabs";
import { LiveBanner } from "@/components/live/live-banner";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { HomeHero } from "@/components/home/home-hero";
import { ResultsTicker } from "@/components/broadcast/results-ticker";
import { TickerShorts } from "@/components/broadcast/ticker-shorts";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { coMainOf } from "@/lib/home-hero";
import { getEventDetail, getLastEventResults, getNextEventHero } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";
import { buildResultsTicker } from "@/lib/results-ticker";
import { getFeaturedFighters, getHomeStats } from "@/lib/queries/fighters";
import { p4pDescription } from "@/lib/p4p-description";
import { formatCount } from "@/lib/format";
import { getRecentNews } from "@/lib/queries/news";
import { getUfcShorts, type UfcShortsList } from "@/lib/ufc-shorts";
import type { FighterCardData } from "@/lib/types";

// Home data (stats, destacados, noticias) cambia como mucho a diario, no en vivo.
// ISR: servir estático y revalidar cada 30 minutos en vez de consultar la BD en
// cada request (#33). Además existe POST /api/revalidate para forzar la
// revalidación bajo demanda. Las páginas que dependen de query params del
// usuario siguen dinámicas.
export const revalidate = 1800;

export const metadata: Metadata = {
  title: { absolute: "MMA STATUS · Perfiles de peleadores UFC y análisis de peleas" },
  description:
    "Explora perfiles reales de peleadores, historial de peleas y estadísticas de rendimiento desde una base de datos de MMA en vivo.",
  alternates: { canonical: "/" },
};

// Rejilla de tarjetas de un libra por libra. Se pinta en SERVIDOR y, si hay
// masculino y femenino, P4PTabs solo decide cuál se ve.
function FighterGrid({ fighters }: { fighters: FighterCardData[] }) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {fighters.map((fighter) => (
        <FighterCard key={fighter.id} fighter={fighter} />
      ))}
    </div>
  );
}

/** The ticker's «▶ Shorts»: it waits for YouTube on its own, inside a Suspense. */
async function ShortsSlot({ shorts }: { shorts: Promise<UfcShortsList> }) {
  const list = await shorts;
  return (
    <TickerShorts
      shorts={list.shorts.slice(0, 8).map(({ id, title, thumbnail }) => ({ id, title, thumbnail }))}
    />
  );
}

export default async function HomePage() {
  // The ticker's shorts, started BEFORE the queries and not awaited here: the
  // promise goes down to the <Suspense> of the ticker's «▶ Shorts». On a warm cache (30 min) it has resolved by the time they
  // render; on a cold one, YouTube does not hold the rest of the home back.
  // getUfcShorts never throws.
  const shortsPromise = getUfcShorts();

  // Noticias recientes (12; HomeNewsSection escoge de ese conjunto sus 6 con
  // foto y las mezcla con 3 vídeos, R10). Con ISR la consulta solo corre al
  // revalidar, así que el coste es irrelevante (#68/#33).
  const [stats, featuredMen, featuredWomen, recentNews, nextEvent, lastEvent] =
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
    ]);

  // The hero's face-off: the main event's detail (odds, tape; cached 60 s,
  // getFightDetail) and the card for its co-main (getEventDetail, 60 s too).
  const mainFightId = nextEvent?.mainEvent?.fightId ?? null;
  const [mainFight, nextCard] = await Promise.all([
    mainFightId != null ? getFightDetail(mainFightId) : Promise.resolve(null),
    nextEvent && mainFightId != null ? getEventDetail(nextEvent.id) : Promise.resolve(null),
  ]);
  const coMain = nextCard && mainFightId != null ? coMainOf(nextCard.bouts, mainFightId) : null;
  // Without a recent event with results the ticker still carries «▶ Shorts»
  // (1.9: the home always had its shorts), under its own label.
  // Short («UFC Doha · 21 nov», final/v2/portada.html): the full name was cut at 768 px.
  const ticker = buildResultsTicker(lastEvent, { short: true }) ?? { label: "Shorts de la UFC", detail: undefined, items: [] };

  // Pestañas solo si hay algo que alternar. Con una sola rejilla (el femenino
  // vacío) se pinta tal cual, sin una pestaña «Masculino» huérfana.
  const p4pPanels = (
    [
      { key: "masculino", label: "Masculino", ...featuredMen },
      { key: "femenino", label: "Femenino", ...featuredWomen },
    ] as const
  ).filter((panel) => panel.fighters.length > 0);
  // «Sin distinción de categoría» dejó de ser verdad el 28-sep-2026: ahora hay
  // un libra por libra de cada sexo. El texto dice QUÉ paneles hay y de dónde
  // salen (ranking o plan B «los de más peleas»), no cuál se está viendo: se
  // pinta aquí, en servidor, y no cambia al alternar pestaña.
  const p4pText = p4pDescription(p4pPanels) ?? undefined;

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
      {/* T3-A: franja EN DIRECTO (cliente; no rompe el ISR de la home). Solo
          aparece con un evento en marcha — la fase previa ya la cubre Up Next. */}
      <LiveBanner />

      {/* The results ticker (cinta, retransmision.css §8) with «▶ Shorts»
          (decision 1 of 27-nov): it replaces the short next to the headline,
          at every width. Same data as the fighter page's (getLastEventResults). */}
      <ResultsTicker
        label={ticker.label}
        detail={ticker.detail}
        items={ticker.items}
        slot={
          <Suspense fallback={null}>
            <ShortsSlot shorts={shortsPromise} />
          </Suspense>
        }
      />

      {/* The hero «Cabecera C» (tanda 5, final/v2/portada.html §1): the next
          main event's face-off, ONCE (it merges the old hero and UpNextHero),
          over the arena, always dark. components/home/home-hero.tsx. */}
      <HomeHero event={nextEvent} fight={mainFight} coMain={coMain} />

      {/* El hueco de directos, entre el hero y los contadores: el directo de la
          velada si está en el aire, y si no UFC TV (peleas en directo o el
          bucle de peleas completas). El orden y el interruptor 'off' viven en
          components/home/home-live-slot.tsx.
          🪤 SIN franja propia: la primera versión lo metió en una <section> con
          `border-b bg-card` a todo lo ancho, y el resultado no se leía como un
          vídeo sino como un cajón enorme cruzando la página. Va en el mismo
          carril que el resto del contenido y el vídeo manda su tamaño; el
          carril lo pone el propio hueco, así que sin vídeo no queda ni el hueco.
          🪤 EN <Suspense> Y FUERA DEL Promise.all: pregunta a YouTube (con 3 s de
          tope y caché de 120 s), y si YouTube va lento el resto de la portada
          no puede quedarse esperándole. El fallback es null: mientras llega, no
          hay nada, que es exactamente lo que habría si no hubiera vídeo.
          ⚠️ PRECIO ACEPTADO: un salto de maquetación. Cuando el hueco llega
          por streaming empuja hacia abajo los contadores y todo lo de debajo
          (~300-560 px). A 390×844 y a 1280×800 el hueco cae por debajo del
          pliegue (el hero ocupa ~750 px) y no se ve; se nota con pantallas
          muy altas o si se baja antes de que llegue. Reservar el alto con un
          esqueleto dejaría el hueco vacío los días sin vídeo, que es lo que
          la regla de arriba prohíbe: lo decide el dueño. */}
      <Suspense fallback={null}>
        <HomeLiveSlot nextEvent={nextEvent} />
      </Suspense>

      {/* Acaba de pasar (FE10): resultados del último evento completado.
          s22, tanda 5: por delante de la banda de cifras, como en
          final/v2/portada.html (hero, comparativa, Resultados, cifras). Va
          DESPUÉS del hueco de directos, que se queda donde estaba: la noche de
          velada el directo sigue justo bajo el hero. */}
      {lastEvent && lastEvent.bouts.length > 0 ? (
        <LastEventSection event={lastEvent} />
      ) : null}

      {/* La base de datos (final/v2/portada.html §4; decision 6 of 27-nov):
          a cage band whose headline says the figure, «17.914 registros de
          estadísticas detrás de cada predicción», in the red of «entonación»
          B (Titular: the <b> is the key figure), and the other three counts
          as a scoreboard. Formatted on the server with the Spanish separator. */}
      <JaulaBand className="hdb" labelledBy="db-t">
        <h2 className="titular" id="db-t" data-cifras="">
          <b>{formatCount(stats.fightStats)}</b> registros de estadísticas detrás de cada predicción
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

      {/* Tus favoritos (isla client): solo se pinta si el navegador tiene
          favoritos guardados; no toca el ISR/caché de datos de la home. */}
      <FavoritesStrip />

      {/* Noticias y vídeos (R10): 6 noticias + 3 vídeos mezclados, a todo el
          ancho, y los botones de «Más noticias y vídeos» y carteleras. */}
      <HomeNewsSection articles={recentNews} />

      {/* Mejores libra por libra (reubicado más abajo) */}
      <section className="mx-auto max-w-7xl space-y-7 border-t border-border px-4 pt-12 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-6">
          <SectionHeading
            eyebrow="Libra por libra"
            title="Mejores libra por libra"
            description={p4pText}
          />
          <Link href="/clasificacion" className="hidden shrink-0 sm:inline-flex">
            <Button
              variant="outline"
              size="lg"
              // Borde rojo de marca (dueño 17-jul, mismo patrón que el CTA "Ver
              // historial completo" de la ficha): era
              // variant="ghost" (sin borde ni fondo) y no se veía. Los prefijos
              // dark:: hacen falta porque outline trae dark:border-input/dark:bg-input.
              className="h-10 border-primary/60 font-semibold text-primary hover:border-primary hover:bg-primary/10 hover:text-primary dark:border-primary/60 dark:bg-transparent dark:hover:border-primary dark:hover:bg-primary/10 dark:hover:text-primary"
            >
              Ver clasificación
              <ArrowRight strokeWidth={2.5} />
            </Button>
          </Link>
        </div>
        {p4pPanels.length > 1 ? (
          <P4PTabs
            label="Libra por libra"
            panels={p4pPanels.map((panel) => ({
              key: panel.key,
              label: panel.label,
              content: <FighterGrid fighters={panel.fighters} />,
            }))}
          />
        ) : p4pPanels.length === 1 ? (
          <FighterGrid fighters={p4pPanels[0].fighters} />
        ) : null}
      </section>
    </div>
  );
}

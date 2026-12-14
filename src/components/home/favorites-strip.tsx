"use client";

import { Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { Pais } from "@/components/country-flag";
import { PlateFace } from "@/components/plate-face";
import { useFavorites } from "@/components/favorites/use-favorites";
import { formatDate } from "@/lib/format";
import type { FighterNationality } from "@/lib/favorites";
import type { FavoriteUpcomingBout } from "@/lib/types";

import "@/app/portada-favoritos.css";

// Franja "Tus favoritos" de la home (isla client). Con favoritos pinta al
// instante desde localStorage (nombre + foto guardados) y enriquece con el
// próximo combate de cada uno vía /api/fighters/upcoming. Esa misma respuesta
// trae el país [b-favoritos]: los guardados antes del 6-dic no lo tenían, y se
// rellena en localStorage para la próxima visita.
//
// portada-4 (14-dic-2026, final/v2/portada.html §5): rebuilt with the new
// site's pieces. With nothing saved it no longer vanishes: one line explains
// the star and offers a fighter to try it with. That line is also what the
// server sends, and it is as tall as the row of fighters, so nothing below
// moves when the browser's list comes in (portada-favoritos.css).
//
// Tope de fichas pintadas: con el máximo de 50 favoritos la fila no acabaría.
const MAX_VISIBLE = 12;

export function FavoritesStrip({
  suggestion = null,
}: {
  /** Someone to try the star with: the red corner of the next main event. */
  suggestion?: { id: number; name: string } | null;
}) {
  const { favorites, toggle, fillNationalities } = useFavorites();
  const [bouts, setBouts] = useState<Map<number, FavoriteUpcomingBout> | null>(
    null,
  );
  // null en `bouts` = cargando; `failed` distingue el error para no afirmar en
  // falso "Sin combate programado" cuando simplemente no hay respuesta.
  const [failed, setFailed] = useState(false);

  const visible = useMemo(() => favorites.slice(0, MAX_VISIBLE), [favorites]);

  // CSV canónico (ordenado y sin duplicados): clave estable del efecto y misma
  // URL entre visitas para aprovechar la caché CDN del endpoint.
  const idsCsv = useMemo(
    () =>
      [...new Set(visible.map((entry) => entry.id))]
        .sort((a, b) => a - b)
        .join(","),
    [visible],
  );

  useEffect(() => {
    if (!idsCsv) {
      return;
    }

    const controller = new AbortController();

    const load = async () => {
      try {
        const response = await fetch(`/api/fighters/upcoming?ids=${idsCsv}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          setFailed(true);
          return;
        }
        const data = (await response.json()) as {
          bouts: FavoriteUpcomingBout[];
          nationalities?: FighterNationality[];
        };
        setBouts(new Map(data.bouts.map((bout) => [bout.fighterId, bout])));
        setFailed(false);
        if (Array.isArray(data.nationalities)) {
          fillNationalities(data.nationalities);
        }
      } catch (error) {
        // El abort del desmontaje no es un fallo; sin red o BD caída sí.
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setFailed(true);
        }
      }
    };

    void load();

    return () => controller.abort();
  }, [idsCsv, fillNationalities]);

  return (
    <section className="band hfav" aria-labelledby="fav-t">
      <div className="wrap hfav__in">
        <h2 className="hfav__t" id="fav-t">
          <Star aria-hidden />
          Tus favoritos
        </h2>
        {favorites.length === 0 ? (
          <p className="hfav__empty">
            <span>Marca a tus luchadores con la estrella de su ficha y aparecerán aquí.</span>
            {suggestion ? <Link href={`/fighters/${suggestion.id}`}>Prueba con {suggestion.name}</Link> : null}
          </p>
        ) : (
          <ul className="hfav__l">
            {visible.map((favorite) => {
              const bout = bouts?.get(favorite.id);
              return (
                <li key={favorite.id} className="hfav__c">
                  <PlateFace name={favorite.name} headshotUrl={favorite.headshotUrl} corner="none" className="" />
                  <div className="hfav__who">
                    <Link className="hfav__n" href={`/fighters/${favorite.id}`}>
                      {favorite.name}
                    </Link>
                    {/* banderas (6-dic): flag + country, when the favourite was saved with it */}
                    <Pais nationality={favorite.nationality} size="s" />
                    {bouts === null ? (
                      <span>{failed ? "No se pudo cargar el próximo combate." : "Cargando próximo combate…"}</span>
                    ) : bout ? (
                      <>
                        <Link
                          className="hfav__b"
                          href={`/fights/${bout.fightId}`}
                          title={[bout.eventName, bout.when].filter(Boolean).join(" · ") || undefined}
                        >
                          vs {bout.opponentName ?? "rival por confirmar"}
                        </Link>
                        {/* the night without its hour («Noche del sáb 6 al dom 7 feb»): with it, the line is cut */}
                        {bout.when || bout.eventDate ? <span>{bout.when?.split(" ·")[0] ?? formatDate(bout.eventDate)}</span> : null}
                      </>
                    ) : (
                      <span>Sin combate programado</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="hfav__x"
                    onClick={() => toggle(favorite)}
                    aria-label={`Quitar a ${favorite.name} de favoritos`}
                    title="Quitar de favoritos"
                  >
                    <Star aria-hidden />
                  </button>
                </li>
              );
            })}
            {favorites.length > MAX_VISIBLE ? (
              <li className="hfav__more">
                {MAX_VISIBLE} de tus {favorites.length} favoritos
              </li>
            ) : null}
          </ul>
        )}
      </div>
    </section>
  );
}

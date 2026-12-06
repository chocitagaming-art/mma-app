"use client";

import { Star } from "lucide-react";

import { useFavorites } from "./use-favorites";

type FavoriteToggleProps = {
  fighter: { id: number; name: string; headshotUrl: string | null; nationality?: string | null };
};

// Estrella de la ficha: guarda/quita al luchador de los favoritos del navegador.
export function FavoriteToggle({ fighter }: FavoriteToggleProps) {
  const { isFavorite, toggle } = useFavorites();
  const active = isFavorite(fighter.id);

  return (
    <button
      type="button"
      onClick={() => toggle(fighter)}
      aria-pressed={active}
      aria-label={
        active
          ? `Quitar a ${fighter.name} de favoritos`
          : `Guardar a ${fighter.name} en favoritos`
      }
      title={active ? "Quitar de favoritos" : "Guardar en favoritos"}
      // s22: the square button of the Retransmisión system (.sq, ficha.css),
      // 48 px. Active = filled ink star: gold is only for champions and belts.
      className="sq fav"
    >
      <Star className="ico" aria-hidden />
    </button>
  );
}

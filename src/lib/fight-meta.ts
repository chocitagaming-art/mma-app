// [d-19] The <meta name="description"> of /fights/[id], by the fight's state.
// The same rule as the page (fights/[id]/page.tsx): cancelled = status
// 'cancelled'; upcoming = no winner and no method (a draw has a method, so it
// is a result). A bout on right now reads as its preview here: the metadata
// does not ask for the live row (getFightDetail keeps its 60 s, untouched).

export type FightMetaInput = {
  red: { name: string };
  blue: { name: string };
  eventName: string | null;
  status: string | null;
  winnerId: number | null;
  method: string | null;
};

export function fightDescription(fight: FightMetaInput): string {
  const pair = `${fight.red.name} vs ${fight.blue.name}`;
  const event = fight.eventName ? ` (${fight.eventName})` : "";
  if (fight.status === "cancelled") {
    return `${pair}${event}, combate cancelado: el cara a cara y las cuotas que había.`;
  }
  if (!fight.winnerId && !fight.method) {
    return `Previa de ${pair}${event}: cara a cara, cuotas de las casas y la predicción del modelo.`;
  }
  return `Resultado de la pelea y comparación de estadísticas para ${pair}${event}.`;
}

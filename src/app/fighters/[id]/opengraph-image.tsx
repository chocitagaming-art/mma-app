import { CARD_SIZE, cardResponse, FighterCard } from "@/lib/share-card/draw";
import { loadFigure } from "@/lib/share-card/photo";
import { fighterCardText } from "@/lib/share-card/text";
import { toHalfBody } from "@/lib/fighter-photo";
import { getFighterDetail } from "@/lib/queries/fighters";
import { parseId } from "@/lib/route-params";

// [crece-2] The picture of a fighter's link: name, record and how the wins came.
// See fights/[id]/opengraph-image.tsx.
export const alt = "Ficha del luchador, en MMA Status";
export const size = CARD_SIZE;
export const contentType = "image/jpeg";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const fighterId = parseId((await params).id);
  const detail = fighterId != null ? await getFighterDetail(fighterId) : null;
  if (!detail) return new Response(null, { status: 404 });

  const figure = await loadFigure(toHalfBody(detail.fighter), {
    corner: null,
    preference: "full-first",
    division: detail.latestWeightClass,
  });
  return cardResponse((assets) => <FighterCard {...assets} text={fighterCardText(detail)} figure={figure} />);
}

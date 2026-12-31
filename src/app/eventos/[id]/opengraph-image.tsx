import { CARD_SIZE, cardResponse, EventCard } from "@/lib/share-card/draw";
import { loadFigure } from "@/lib/share-card/photo";
import { eventCardText } from "@/lib/share-card/text";
import { halfBodyPair } from "@/lib/fighter-photo";
import { getEventDetail } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";
import { parseId } from "@/lib/route-params";

// [crece-2] The picture of an event's link: its main event on the cage. See
// fights/[id]/opengraph-image.tsx.
export const alt = "La velada, en MMA Status";
export const size = CARD_SIZE;
export const contentType = "image/jpeg";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const eventId = parseId((await params).id);
  const event = eventId != null ? await getEventDetail(eventId) : null;
  if (!event) return new Response(null, { status: 404 });

  const text = eventCardText(event, new Date());
  // The card's rows bring no body photos: the main event's page does.
  const main = text.mainFightId != null ? await getFightDetail(text.mainFightId) : null;
  const [red, blue] = main ? halfBodyPair(main.red, main.blue) : [null, null];
  const figure = (fighter: typeof red, corner: "red" | "blue") =>
    fighter ? loadFigure(fighter, { corner, preference: "standing-first", division: main?.weightClass ?? null }) : null;
  const [redFigure, blueFigure] = await Promise.all([figure(red, "red"), figure(blue, "blue")]);
  return cardResponse((assets) => <EventCard {...assets} text={text} red={redFigure} blue={blueFigure} />);
}

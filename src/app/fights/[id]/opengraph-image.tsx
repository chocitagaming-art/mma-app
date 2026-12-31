import { CARD_SIZE, cardResponse, FightCard } from "@/lib/share-card/draw";
import { loadFigure } from "@/lib/share-card/photo";
import { fightCardText } from "@/lib/share-card/text";
import { fullBodyPair, halfBodyPair } from "@/lib/fighter-photo";
import { getFightDetail } from "@/lib/queries/fights";
import { parseId } from "@/lib/route-params";

// [crece-2] What WhatsApp, Telegram or X show when somebody sends the link of a
// fight. Made when it is asked for, never in the build (8.800 fights), and kept
// 10 minutes by the CDN (cardResponse).
export const alt = "El combate, en MMA Status";
export const size = CARD_SIZE;
export const contentType = "image/jpeg";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const fightId = parseId((await params).id);
  const fight = fightId != null ? await getFightDetail(fightId) : null;
  if (!fight) return new Response(null, { status: 404 });

  const text = fightCardText(fight, new Date());
  // A result is the end of the film (whole bodies); before it, the poster's halves.
  const [red, blue] = text.state === "result" ? fullBodyPair(fight.red, fight.blue) : halfBodyPair(fight.red, fight.blue);
  const figure = (fighter: typeof red, corner: "red" | "blue") =>
    loadFigure(fighter, { corner, preference: "standing-first", division: fight.weightClass, dark: text.loser === corner });
  const [redFigure, blueFigure] = await Promise.all([figure(red, "red"), figure(blue, "blue")]);
  return cardResponse((assets) => <FightCard {...assets} text={text} red={redFigure} blue={blueFigure} />);
}

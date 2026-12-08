import { ICS_CACHE_CONTROL, buildEventIcs, icsFilename } from "@/lib/event-ics";
import { getEventDetail } from "@/lib/queries/events";
import { parseId } from "@/lib/route-params";

// [d-20] /eventos/<id>/calendario.ics: «Añadir al calendario» of «La sala»
// (/en-vivo, Thursday and Friday), the night's segments as an iCalendar file
// (lib/event-ics.ts). Read-only: getEventDetail as is (🪤 its 60 s cache is
// not raised), and no cache of its own on top (no CDN minute: the file is
// never older than the event page).
// 404 for an id that is not one, an event that does not exist, a card with no
// time yet or a night well over (12 h after its last segment started).
export const runtime = "nodejs";
// Never pre-rendered at build time (it would query the database then).
export const dynamic = "force-dynamic";

function notFound(): Response {
  return new Response("No hay calendario para este evento.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store, max-age=0" },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const eventId = parseId(id);
  if (eventId == null) return notFound();
  const event = await getEventDetail(eventId);
  if (!event) return notFound();
  const body = buildEventIcs(event, new Date());
  if (!body) return notFound();
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFilename(event)}"`,
      "Cache-Control": ICS_CACHE_CONTROL,
    },
  });
}

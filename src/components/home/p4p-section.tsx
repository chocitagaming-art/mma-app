import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { HeadlineSegs } from "@/components/broadcast/titular";
import { P4PList } from "@/components/home/p4p-list";
import { P4PHeadline, P4PTabs } from "@/components/home/p4p-tabs";
import { formatDate } from "@/lib/format";
import { p4pDescription } from "@/lib/p4p-description";
import { p4pHeadline } from "@/lib/p4p-headline";
import type { FeaturedFighters } from "@/lib/queries/fighters.list";

// «Libra por libra» of the home (final/v2/portada.html §7): a cage band with its
// spotlight, the quiet rotulo, one headline per tab written from the data, the
// Masculino / Femenino tabs and six rows each. Rendered on the server; only the
// tab switch is a client island (P4PTabs).
export function P4PSection({ men, women }: { men: FeaturedFighters; women: FeaturedFighters }) {
  // Tabs only if there is something to switch: with one list (the women's one
  // empty) it is painted alone, with no orphan «Masculino» tab.
  const panels = (
    [
      { key: "masculino", label: "Masculino", female: false, ...men },
      { key: "femenino", label: "Femenino", female: true, ...women },
    ] as const
  )
    .filter((panel) => panel.fighters.length > 0)
    .map((panel) => {
      const segs = p4pHeadline(panel.fighters, { female: panel.female, source: panel.source });
      return {
        ...panel,
        // «Titulares» option 2: «cinturón» in gold, the colour of belts.
        headline: segs ? <HeadlineSegs segs={segs} keyword={{ re: /cinturón/, tone: "belt" }} /> : null,
        content: <P4PList fighters={panel.fighters} female={panel.female} />,
      };
    });
  if (panels.length === 0) {
    return null;
  }
  // Which lists there are and where they come from (ranking or the «most
  // fights» fallback); it does not change with the tab.
  const lede = p4pDescription(panels) ?? undefined;
  // juez-14: the date of the ranking itself, as /clasificacion says it. Only when every list on screen
  // IS the ranking: the «most fights» fallback has no date and is no ranking.
  const date = panels.every((panel) => panel.source === "ranking") ? panels[0].snapshotDate : null;

  return (
    <JaulaBand className="p4p" labelledBy="p4p-t">
      <Rotulo
        title="Libra por libra"
        id="p4p-t"
        meta={date ? `Clasificación oficial · actualizada el ${formatDate(date)}` : undefined}
      />
      {panels.length > 1 ? (
        <P4PTabs
          label="Libra por libra"
          lede={lede}
          panels={panels.map(({ key, label, headline, content }) => ({ key, label, headline, content }))}
        />
      ) : (
        <>
          <P4PHeadline headline={panels[0].headline} lede={lede} />
          {panels[0].content}
        </>
      )}
      <div className="p4p-foot">
        <BroadcastLink href="/clasificacion" variant="line">
          Ver clasificación
        </BroadcastLink>
      </div>
    </JaulaBand>
  );
}

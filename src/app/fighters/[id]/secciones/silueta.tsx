import { Rotulo } from "@/components/broadcast/rotulo";
import { FocoBand } from "@/components/fighter/foco-band";
import { StrikeSilhouetteAir, StrikeSilhouetteHeadline } from "@/components/fighter/strike-silhouette-air";
import type { getFighterStrikeProfile } from "@/lib/queries/fighters";

// 5 · Strike silhouette (UFC), on a cage band whose spotlight comes on as it
// scrolls in (FocoBand, shared with /fights: not touched here). Styles:
// ficha-silueta.css and ficha-ac-silueta.css.

export function SiluetaSection({
  profile,
  hasUfcStats,
}: {
  profile: Awaited<ReturnType<typeof getFighterStrikeProfile>>;
  /** Without a UFC stats sheet there is nothing to draw: no band at all. */
  hasUfcStats: boolean;
}) {
  if (!hasUfcStats) return null;
  return (
    <FocoBand labelledBy="sl-t">
      <Rotulo
        id="sl-t"
        title="Silueta de golpes"
        meta={
          <>
            <b>Dónde golpea y dónde le golpean</b> · golpes significativos UFC
          </>
        }
      />
      <StrikeSilhouetteHeadline profile={profile} />
      <StrikeSilhouetteAir profile={profile} />
    </FocoBand>
  );
}

import { displayLastName } from "@/lib/fight-headline";
import { buildRadarView, type FightSkillRadar, type RadarCornerName } from "@/lib/skill-radar";

import { SkillRadarFigure } from "./skill-radar-figure";

// d-4 · Skill radar of the fight page (final/pelea.html §17). Server side: it
// builds the view model (figures, biggest gap, the plain-words percentile line)
// so the client island only gets plain data, and the surname rules
// (lib/fight-headline.ts) stay out of the browser bundle.
export function SkillRadar({
  radar,
  redName,
  blueName,
}: {
  radar: FightSkillRadar;
  redName: string;
  blueName: string;
}) {
  if (!radar.red && !radar.blue) return null;

  let red: RadarCornerName = { name: redName, short: displayLastName(redName) || redName };
  let blue: RadarCornerName = { name: blueName, short: displayLastName(blueName) || blueName };
  // Same surname on both corners (brothers, namesakes): «+10 Silva» would say nothing.
  if (red.short === blue.short) {
    red = { name: redName, short: redName };
    blue = { name: blueName, short: blueName };
  }

  return <SkillRadarFigure view={buildRadarView(radar, red, blue)} />;
}

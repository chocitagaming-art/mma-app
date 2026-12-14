// The two ways of drawing a bout row (EventBoutRow's headshotSize), in a file
// of their own so a loading skeleton can draw the SAME boxes as the real row
// without importing the component.

export type RowLayout = {
  // The real row's class. Its geometry (grid, gaps, padding, alignment) is
  // what the skeletons share (rowGeometry); ROW_INTERACTION is what makes it a
  // link (group, hover, transition), and only the real row carries it: a
  // skeleton row that lit up on hover would look clickable.
  row: string;
  redCorner: string;
  blueCorner: string;
  // The face's height (`--h` of PlateFace, whose plate is 1.02 × as wide).
  headshot: string;
  // The plate in its corner's colour, or grey.
  cornerColour: boolean;
  // Spread onto PlateFace.
  photo: { quality?: "hd"; sizes?: string };
  text: string;
  // The name inside its line, next to the flag and the rank badge (#12).
  name: string;
  centre: string;
};

// What makes the real row a link. Every layout's `row` carries all of it.
export const ROW_INTERACTION = ["group", "transition-colors", "hover:bg-muted/50"] as const;

/** The row's geometry without ROW_INTERACTION: what a skeleton row draws. */
export function rowGeometry(layout: RowLayout): string {
  const interaction: readonly string[] = ROW_INTERACTION;
  return layout.row
    .split(" ")
    .filter((token) => !interaction.includes(token))
    .join(" ");
}

// "default": only the «Peleas canceladas» of /eventos/[id] draw it since
// 30-oct-2026: folded and small on purpose (src/lib/bout-row-callsites.test.ts).
// [n-27] The owner, 14-dic: the small slanted plate in GREY, discreet.
//
// "large": the live card of /eventos/[id] and /ufc-hoy (owner, 30-oct), on the
// plate of its corner's colour (n-27): a 72 px face on phones and 96 from sm.
// Side by side, a bigger face eats the NAME's width — at 768 the red corner of
// the main event is 231 px and «Alexander Volkanovski» with his flag needs 151.
// So below lg each corner STACKS (face on top, name and record under it, full
// corner width), and only from lg (corners of 335+ px) does the face go back
// beside the text. The centre column stays as tall as the faces, so «VS» sits
// on their midline.
//
// `sizes` is the width the PICTURE is painted at: 1.6 × the height, 115 px in
// the 72 px plate and 154 in the 96 one. A 1x screen keeps the 256 copy; a
// retina one takes the ufc.com original where the copy falls short.
export const ROW_LAYOUTS: Record<"default" | "large", RowLayout> = {
  default: {
    // Up to 380 px a corner leaves 50-70 px beside the face and «Australia» with
    // its flag needs 71: there it stacks, like the large one. With the «Título»
    // plate (50 px more of centre) and the comparison's button (36), up to 403.
    // In between, a country whose longest word does not fit drops its flag to a
    // line of its own (evento.css, .bout__s .pais).
    row: "group grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-3 transition-colors hover:bg-muted/50 max-[381px]:items-start has-[.plate--gold]:max-[404px]:items-start sm:gap-4 sm:px-5",
    redCorner:
      "flex min-w-0 items-center gap-2.5 max-[381px]:flex-col max-[381px]:items-start group-has-[.plate--gold]:max-[404px]:flex-col group-has-[.plate--gold]:max-[404px]:items-start sm:gap-3",
    blueCorner:
      "flex min-w-0 flex-row-reverse items-center gap-2.5 text-right max-[381px]:flex-col max-[381px]:items-end group-has-[.plate--gold]:max-[404px]:flex-col group-has-[.plate--gold]:max-[404px]:items-end sm:gap-3",
    // F4: a smaller face on the phone, to leave the name its room.
    headshot: "[--h:36px] opacity-75 sm:[--h:48px]",
    cornerColour: false,
    photo: {},
    text: "min-w-0 max-[381px]:w-full group-has-[.plate--gold]:max-[404px]:w-full",
    name: "min-w-0 flex-1 truncate",
    centre: "flex shrink-0 flex-col items-center text-center",
  },
  large: {
    // items-start below lg: the corners grow downwards with their record, and
    // a centred short corner would put its face lower than the other one.
    row: "group grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-3 py-3 transition-colors hover:bg-muted/50 sm:gap-4 sm:px-5 lg:items-center",
    redCorner: "flex min-w-0 flex-col items-start gap-2 lg:flex-row lg:items-center lg:gap-4",
    blueCorner:
      "flex min-w-0 flex-col items-end gap-2 text-right lg:flex-row-reverse lg:items-center lg:gap-4",
    headshot: "[--h:72px] sm:[--h:96px]",
    cornerColour: true,
    photo: { quality: "hd", sizes: "(min-width: 640px) 154px, 116px" },
    // w-full while stacked: the name truncates against the corner, not
    // against its own width.
    text: "w-full min-w-0 lg:w-auto",
    // No flex-1: stacked, the name's line is the whole corner, and a name that
    // grew to fill it pushed the rank badge (#12) to the far end, under the VS
    // — 27-135 px away from the name (/eventos/1099 at 390 and 768, 29-oct).
    // min-w-0 + truncate still cut a name that does not fit.
    name: "min-w-0 truncate",
    centre:
      "flex min-h-18 shrink-0 flex-col items-center justify-center text-center sm:min-h-24 lg:min-h-0",
  },
};

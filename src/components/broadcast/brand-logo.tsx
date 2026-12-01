import {
  BRAND_RED,
  BRAND_WHITE,
  MMA_PATH,
  PILOT,
  STATUS_PATH,
  STATUS_PLATE_PATH,
  WORDMARK_VIEWBOX,
} from "@/lib/brand-mark";

/**
 * The logo «Piloto y placa» (s22, owner 28-nov) as an inline SVG: no request and
 * no font (the letters are outlines), so it also paints on /offline with no
 * network. «MMA» takes `currentColor` (the header sets the air ink: it reads on
 * the always-dark header in both themes); the pilot, the plate and «STATUS» are
 * fixed brand colours. Named «MMA Status» for assistive technology.
 */
export function BrandLogo({ className = "logo-ac" }: { className?: string }) {
  const { cx, cy, r, ringR, ringWidth, ringOpacity } = PILOT;
  return (
    // width/height: the header size when even the CSS is missing (an /offline
    // painted before the stylesheet was ever cached); the CSS sets the real one.
    <svg
      className={className}
      viewBox={WORDMARK_VIEWBOX}
      width={189}
      height={40}
      role="img"
      aria-label="MMA Status"
      focusable="false"
    >
      {/* data-pilot: the hooks of the «● REC» blink while a card is live (t6-9,
          retransmision.css); the shape never changes. */}
      <circle data-pilot="dot" cx={cx} cy={cy} r={r} fill={BRAND_RED} />
      <circle
        data-pilot="ring"
        cx={cx}
        cy={cy}
        r={ringR}
        fill="none"
        stroke={BRAND_RED}
        strokeOpacity={ringOpacity}
        strokeWidth={ringWidth}
      />
      <path data-ink d={MMA_PATH} fill="currentColor" />
      <path d={STATUS_PLATE_PATH} fill={BRAND_RED} />
      <path d={STATUS_PATH} fill={BRAND_WHITE} />
    </svg>
  );
}

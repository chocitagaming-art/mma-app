import { countryNameEs, nationalityToCountryCode } from "@/lib/flags";
import { cn } from "@/lib/utils";

type CountryFlagProps = {
  nationality: string | null | undefined;
  className?: string;
};

// Small SVG flag (flagcdn) for a nationality, or nothing if we can't resolve a country.
// Plain <img> (not next/image) so we avoid remotePatterns config; SVG stays crisp at any size.
// Never loading="lazy" (here or in <Pais>): an unfetched flag is just its 1 px ring, an empty
// square below the fold ([banderas], 7-dic: China, UAE, England on /fighters). A flag is a few
// hundred bytes and the same few repeat across a page, so it loads with the page; fetchPriority
// "low" keeps it behind the photos and keeps React from hoisting a <link rel=preload> per flag.
// Only the flag: the Hall of Fame («foto y bandera»). Every fighter elsewhere takes <Pais>.
export function CountryFlag({ nationality, className }: CountryFlagProps) {
  const code = nationalityToCountryCode(nationality);
  if (!code) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://flagcdn.com/${code}.svg`}
      alt=""
      width={20}
      height={15}
      fetchPriority="low"
      decoding="async"
      className={cn(
        "inline-block h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-border",
        className,
      )}
    />
  );
}

type PaisProps = {
  nationality: string | null | undefined;
  /** «m»: 20×14 flag (under a name, in a row); «s»: 16×11, inside a plate. */
  size?: "s" | "m";
  className?: string;
  /** Text when there is no country (the fighter page's plate); without it, nothing. */
  fallback?: string;
};

/**
 * THE piece for a fighter's country (banderas, option 1 of banderas.html, the
 * owner's choice on 6-dic): the flag and the country's name in Spanish, on
 * every fighter and at every width. The flag is decoration (alt=""): the name
 * says the country. Styles: retransmision.css, «PAÍS».
 */
export function Pais({ nationality, size = "m", className, fallback }: PaisProps) {
  const name = countryNameEs(nationality);
  const cls = cn("pais", size === "s" && "pais--s", className);
  if (!name) {
    return fallback ? (
      <span className={cls}>
        <span className="pais__n">{fallback}</span>
      </span>
    ) : null;
  }
  const code = nationalityToCountryCode(nationality);
  return (
    <span className={cls}>
      {code ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="pais__b"
          src={`https://flagcdn.com/${code}.svg`}
          alt=""
          width={size === "s" ? 16 : 20}
          height={size === "s" ? 11 : 14}
          fetchPriority="low"
          decoding="async"
        />
      ) : null}
      <span className="pais__n">{name}</span>
    </span>
  );
}

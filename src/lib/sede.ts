// The city of an event, in Spanish, out of ESPN/ufc.com's location string
// («The Venue, Riyadh, Saudi Arabia» → «Riad»). Remodelación s22: «sedes en
// español» (DESIGN §17). Titles of official videos are quoted as they are; our
// own text names the city.

import { countryNameEs, nationalityToCountryCode } from "@/lib/flags";

// Cities whose Spanish name differs (or that are often written with the venue).
const ES: Record<string, string> = {
  "riyadh": "Riad",
  "abu dhabi": "Abu Dabi",
  "paris": "París",
  "london": "Londres",
  "new york": "Nueva York",
  "mexico city": "Ciudad de México",
  "rio de janeiro": "Río de Janeiro",
  "sao paulo": "São Paulo",
  "são paulo": "São Paulo",
  "macau": "Macao",
  "macao": "Macao",
  "shanghai": "Shanghái",
  "singapore": "Singapur",
  "seoul": "Seúl",
  "tokyo": "Tokio",
  "baku": "Bakú",
  "copenhagen": "Copenhague",
  "stockholm": "Estocolmo",
  "hamburg": "Hamburgo",
  "prague": "Praga",
  "dublin": "Dublín",
  "sydney": "Sídney",
  "philadelphia": "Filadelfia",
  "new orleans": "Nueva Orleans",
  "montreal": "Montreal",
  "doha": "Doha",
  "las vegas": "Las Vegas",
  // [sedes-es] More UFC hosts whose Spanish name differs.
  "new york city": "Nueva York",
  "moscow": "Moscú",
  "berlin": "Berlín",
  "krakow": "Cracovia",
  "rotterdam": "Róterdam",
  "belem": "Belém",
  "goiania": "Goiânia",
  "jaragua do sul": "Jaraguá do Sul",
};

// A first segment with one of these words is the venue, not the city.
const VENUE = /\b(arena|center|centre|venue|hall|apex|stadium|dome|garden|place|forum|coliseum|pavilion|park|theater|theatre|lusail)\b/i;

export function ciudadDeLaSede(location: string | null | undefined): string | null {
  const parts = (location ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const known = parts.find((p) => ES[p.toLowerCase()]);
  if (known) return ES[known.toLowerCase()];
  const city = parts.length > 1 && VENUE.test(parts[0]) ? parts[1] : parts[0];
  return ES[city.toLowerCase()] ?? city;
}

/**
 * The venue and the city, short and in Spanish, for one line: «The Venue,
 * Riad» (final/v2/portada.html §1, the home hero's panel), not «The Venue,
 * Riyadh, Saudi Arabia». Without a venue in front, the city alone.
 */
export function sedeCorta(location: string | null | undefined): string | null {
  const city = ciudadDeLaSede(location);
  if (!city) return null;
  const first = (location ?? "").split(",")[0].trim();
  const isVenue = first !== "" && VENUE.test(first) && ES[first.toLowerCase()] == null;
  return isVenue && first !== city ? `${first}, ${city}` : city;
}

// [sedes-es] Regions (states, provinces, nations of the UK) whose Spanish name
// differs, by their full name. The abbreviations go in ABREVIATURAS.
const REGION_ES: Record<string, string> = {
  "england": "Inglaterra",
  "scotland": "Escocia",
  "wales": "Gales",
  "northern ireland": "Irlanda del Norte",
  "new york": "Nueva York",
  "new jersey": "Nueva Jersey",
  "new mexico": "Nuevo México",
  "pennsylvania": "Pensilvania",
  "north carolina": "Carolina del Norte",
  "south carolina": "Carolina del Sur",
  "louisiana": "Luisiana",
  "missouri": "Misuri",
  "hawaii": "Hawái",
  "british columbia": "Columbia Británica",
  "nova scotia": "Nueva Escocia",
  "new south wales": "Nueva Gales del Sur",
  "western australia": "Australia Occidental",
  "south australia": "Australia Meridional",
  "ile-de-france": "Isla de Francia",
  "zuid-holland": "Holanda Meridional",
  "nuevo leon": "Nuevo León",
  "ceara": "Ceará",
  "goias": "Goiás",
  "para": "Pará",
};

// [sedes-es] The postal abbreviations ufc.com writes («Las Vegas, NV»), per
// country: «WA» is Washington in the US and Western Australia in Australia.
const ABREVIATURAS: Record<string, Record<string, string>> = {
  us: {
  "al": "Alabama", "az": "Arizona", "ca": "California", "co": "Colorado", "ct": "Connecticut",
  "fl": "Florida", "ga": "Georgia", "ia": "Iowa", "id": "Idaho", "il": "Illinois", "in": "Indiana",
  "ky": "Kentucky", "la": "Luisiana", "ma": "Massachusetts", "mi": "Míchigan", "mn": "Minnesota",
  "mo": "Misuri", "ms": "Misisipi", "nc": "Carolina del Norte", "ne": "Nebraska", "nj": "Nueva Jersey",
  "nm": "Nuevo México", "nv": "Nevada", "ny": "Nueva York", "oh": "Ohio", "ok": "Oklahoma",
  "or": "Oregón", "pa": "Pensilvania", "sc": "Carolina del Sur", "tn": "Tennessee", "tx": "Texas",
  "ut": "Utah", "va": "Virginia", "wa": "Washington", "wi": "Wisconsin",
  },
  ca: {
  "ab": "Alberta", "bc": "Columbia Británica", "mb": "Manitoba", "on": "Ontario", "qc": "Quebec",
  "ns": "Nueva Escocia",
  },
  au: {
  "nsw": "Nueva Gales del Sur", "qld": "Queensland", "vic": "Victoria", "wa": "Australia Occidental",
  },
};

/**
 * A region in Spanish: its full name, or its abbreviation read with the
 * venue's country code. Without a country (`null`), the US first (ufc.com's
 * «Sacramento, CA»), then Canada and Australia.
 */
function regionEs(key: string, country: string | null): string | undefined {
  if (REGION_ES[key] != null) return REGION_ES[key];
  if (country != null) return ABREVIATURAS[country]?.[key];
  return ABREVIATURAS.us[key] ?? ABREVIATURAS.ca[key] ?? ABREVIATURAS.au[key];
}

// Words that stay in capitals when a shouted («RIYADH, SAUDI ARABIA») location
// is brought back to normal case.
const SIGLAS = new Set(["UFC", "APEX", "ABHA", "CDMX", "O2", "DC", "USA", "UK", "UAE", "TBD"]);

// Linking words that go in lower case inside a name («Palacio de los
// Deportes», «São José do Rio Preto»), never as its first word.
const ENLACES = new Set(["de", "del", "do", "dos", "da", "das", "la", "las", "los", "el", "y", "e", "of", "the", "and"]);

function sinAcentos(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** «THE VENUE» → «The Venue»; mixed case («ABHA Arena») stays as it comes. */
function mayusculasNormales(part: string): string {
  if (part !== part.toUpperCase() || part === part.toLowerCase()) return part;
  return part
    .split(/(\s+|-)/)
    .map((w, i) => {
      if (i > 0 && ENLACES.has(w.toLowerCase())) return w.toLowerCase();
      if (SIGLAS.has(w) || /^[A-Z]{1,2}$/.test(w)) return w;
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join("");
}

/**
 * [sedes-es] The whole venue in Spanish and in normal case, for the screens
 * that show it in full (event header, /eventos, /ufc-hoy, the fight page,
 * search, JSON-LD name): «The Venue, Riyadh, Saudi Arabia» → «The Venue, Riad
 * (Arabia Saudí)», «Las Vegas, Nevada, USA» → «Las Vegas, Nevada (Estados
 * Unidos)». Same shape as the mock-ups (final/evento-pasado.html) and as the
 * fighter's birthplace (birthPlaceEs): the country in brackets, named by
 * countryNameEs. The venue's own name is not translated; a repeated part
 * («Abu Dhabi, Abu Dhabi») goes once; an unknown city stays as it comes.
 */
export function sedeEs(location: string | null | undefined): string | null {
  const shouted = (location ?? "") === (location ?? "").toUpperCase();
  const parts = (location ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (shouted ? mayusculasNormales(p) : p));
  if (parts.length === 0) return null;

  // The last part is the country only when it is one and not a state code
  // («Sacramento, CA» is California, not Canada).
  const last = parts[parts.length - 1];
  const lastIsRegion = regionEs(last.toLowerCase(), null) != null;
  const isCountry = parts.length > 1 || !lastIsRegion;
  const code = isCountry && !lastIsRegion ? nationalityToCountryCode(last) : null;
  const country = code ? countryNameEs(last) : null;
  const place = country ? parts.slice(0, -1) : parts;

  const translated: string[] = [];
  place.forEach((part, i) => {
    const key = part.toLowerCase();
    const isVenue = i === 0 && place.length > 1 && VENUE.test(part) && ES[key] == null;
    const es = isVenue ? part : (ES[key] ?? regionEs(key, code) ?? part);
    const prev = translated[translated.length - 1];
    if (prev != null && sinAcentos(prev) === sinAcentos(es)) return;
    translated.push(es);
  });
  if (country && translated.length > 0 && sinAcentos(translated[translated.length - 1]) === sinAcentos(country)) {
    translated.pop();
  }

  const text = translated.join(", ");
  if (!country) return text || null;
  return text ? `${text} (${country})` : country;
}

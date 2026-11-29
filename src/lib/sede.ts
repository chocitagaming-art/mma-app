// The city of an event, in Spanish, out of ESPN/ufc.com's location string
// («The Venue, Riyadh, Saudi Arabia» → «Riad»). Remodelación s22: «sedes en
// español» (DESIGN §17). Titles of official videos are quoted as they are; our
// own text names the city.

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

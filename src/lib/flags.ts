// Maps a free-text nationality (as stored in the DB, e.g. "USA", "United States",
// "Brazil", "Russia") to an ISO 3166-1 alpha-2 country code, used to render a flag.
// The data is messy (aliases, regions, "Unknown"), so we normalize aggressively and
// keep a generous alias table. Returns null when we can't confidently resolve a flag.

const NAME_TO_ISO2: Record<string, string> = {
  // North America
  "united states": "us",
  "united states of america": "us",
  usa: "us",
  us: "us",
  america: "us",
  american: "us",
  canada: "ca",
  canadian: "ca",
  mexico: "mx",
  mexican: "mx",

  // South / Central America
  brazil: "br",
  brasil: "br",
  brazilian: "br",
  argentina: "ar",
  argentine: "ar",
  argentinian: "ar",
  chile: "cl",
  chilean: "cl",
  peru: "pe",
  peruvian: "pe",
  colombia: "co",
  colombian: "co",
  venezuela: "ve",
  venezuelan: "ve",
  ecuador: "ec",
  uruguay: "uy",
  uruguayan: "uy",
  paraguay: "py",
  bolivia: "bo",
  cuba: "cu",
  cuban: "cu",
  "dominican republic": "do",
  dominican: "do",
  "puerto rico": "pr",
  "puerto rican": "pr",
  panama: "pa",
  panamanian: "pa",
  "costa rica": "cr",
  "costa rican": "cr",
  guatemala: "gt",
  honduras: "hn",
  "el salvador": "sv",
  nicaragua: "ni",
  jamaica: "jm",
  jamaican: "jm",
  "trinidad and tobago": "tt",
  suriname: "sr",
  guyana: "gy",
  haiti: "ht",
  haitian: "ht",
  bahamas: "bs",
  aruba: "aw",
  anguilla: "ai",

  // Western Europe
  "united kingdom": "gb",
  uk: "gb",
  "great britain": "gb",
  britain: "gb",
  british: "gb",
  // banderas (the owner, 6-dic): each home nation with its own flag, as the
  // broadcast does. flagcdn serves these subdivision codes; the names are in
  // NAMES_ES below (Intl.DisplayNames does not know them).
  england: "gb-eng",
  english: "gb-eng",
  scotland: "gb-sct",
  scottish: "gb-sct",
  wales: "gb-wls",
  welsh: "gb-wls",
  "northern ireland": "gb-nir",
  ireland: "ie",
  irish: "ie",
  france: "fr",
  french: "fr",
  germany: "de",
  german: "de",
  spain: "es",
  espana: "es",
  spanish: "es",
  italy: "it",
  italia: "it",
  italian: "it",
  portugal: "pt",
  portuguese: "pt",
  netherlands: "nl",
  holland: "nl",
  dutch: "nl",
  belgium: "be",
  belgian: "be",
  switzerland: "ch",
  swiss: "ch",
  austria: "at",
  austrian: "at",
  luxembourg: "lu",
  malta: "mt",
  cyprus: "cy",

  // Nordics
  sweden: "se",
  swedish: "se",
  norway: "no",
  norwegian: "no",
  denmark: "dk",
  danish: "dk",
  finland: "fi",
  finnish: "fi",
  iceland: "is",
  icelandic: "is",

  // Eastern Europe / Caucasus / Central Asia
  russia: "ru",
  "russian federation": "ru",
  russian: "ru",
  dagestan: "ru",
  ukraine: "ua",
  ukrainian: "ua",
  poland: "pl",
  polish: "pl",
  "czech republic": "cz",
  czechia: "cz",
  czech: "cz",
  slovakia: "sk",
  slovak: "sk",
  hungary: "hu",
  hungarian: "hu",
  romania: "ro",
  romanian: "ro",
  bulgaria: "bg",
  bulgarian: "bg",
  greece: "gr",
  greek: "gr",
  croatia: "hr",
  croatian: "hr",
  serbia: "rs",
  serbian: "rs",
  "bosnia and herzegovina": "ba",
  bosnia: "ba",
  bosnian: "ba",
  slovenia: "si",
  slovenian: "si",
  montenegro: "me",
  "north macedonia": "mk",
  macedonia: "mk",
  albania: "al",
  albanian: "al",
  kosovo: "xk",
  lithuania: "lt",
  lithuanian: "lt",
  latvia: "lv",
  latvian: "lv",
  estonia: "ee",
  estonian: "ee",
  belarus: "by",
  belarusian: "by",
  moldova: "md",
  georgia: "ge",
  georgian: "ge",
  armenia: "am",
  armenian: "am",
  azerbaijan: "az",
  azerbaijani: "az",
  kazakhstan: "kz",
  kazakh: "kz",
  kyrgyzstan: "kg",
  uzbekistan: "uz",
  tajikistan: "tj",
  turkmenistan: "tm",
  mongolia: "mn",
  mongolian: "mn",

  // Middle East / North Africa
  turkey: "tr",
  turkiye: "tr",
  turkish: "tr",
  israel: "il",
  israeli: "il",
  lebanon: "lb",
  jordan: "jo",
  "saudi arabia": "sa",
  "united arab emirates": "ae",
  uae: "ae",
  iran: "ir",
  iranian: "ir",
  iraq: "iq",
  syria: "sy",
  palestine: "ps",
  kuwait: "kw",
  qatar: "qa",
  bahrain: "bh",
  oman: "om",
  yemen: "ye",
  egypt: "eg",
  egyptian: "eg",
  morocco: "ma",
  moroccan: "ma",
  algeria: "dz",
  algerian: "dz",
  tunisia: "tn",
  tunisian: "tn",
  libya: "ly",

  // Sub-Saharan Africa
  nigeria: "ng",
  nigerian: "ng",
  cameroon: "cm",
  cameroonian: "cm",
  "south africa": "za",
  "south african": "za",
  ghana: "gh",
  ghanaian: "gh",
  kenya: "ke",
  kenyan: "ke",
  "democratic republic of the congo": "cd",
  "dr congo": "cd",
  "democratic republic of congo": "cd",
  congo: "cd",
  angola: "ao",
  angolan: "ao",
  senegal: "sn",
  "ivory coast": "ci",
  "cote d'ivoire": "ci",
  ethiopia: "et",
  tanzania: "tz",
  uganda: "ug",
  zimbabwe: "zw",
  mozambique: "mz",
  mauritius: "mu",
  niger: "ne",
  "cape verde": "cv",
  "cabo verde": "cv",

  // Asia / Oceania
  china: "cn",
  chinese: "cn",
  japan: "jp",
  japanese: "jp",
  "south korea": "kr",
  korea: "kr",
  "republic of korea": "kr",
  korean: "kr",
  "north korea": "kp",
  thailand: "th",
  thai: "th",
  vietnam: "vn",
  vietnamese: "vn",
  philippines: "ph",
  filipino: "ph",
  indonesia: "id",
  indonesian: "id",
  malaysia: "my",
  malaysian: "my",
  singapore: "sg",
  myanmar: "mm",
  cambodia: "kh",
  laos: "la",
  india: "in",
  indian: "in",
  pakistan: "pk",
  pakistani: "pk",
  bangladesh: "bd",
  "sri lanka": "lk",
  nepal: "np",
  afghanistan: "af",
  afghan: "af",
  australia: "au",
  australian: "au",
  "new zealand": "nz",
  samoa: "ws",
  samoan: "ws",
  tonga: "to",
  tongan: "to",
  fiji: "fj",
  fijian: "fj",
  guam: "gu",
  "solomon islands": "sb",
  "hong kong": "hk",
};

// Spanish names Intl.DisplayNames does not give, or gives too long for a
// fighter's line («RAE de Hong Kong (China)», «Myanmar (Birmania)»...). Also
// keeps these the same on the server and in the browser, whatever ICU each has.
const NAMES_ES: Record<string, string> = {
  "gb-eng": "Inglaterra",
  "gb-sct": "Escocia",
  "gb-wls": "Gales",
  "gb-nir": "Irlanda del Norte",
  hk: "Hong Kong",
  ps: "Palestina",
  mm: "Myanmar",
  ci: "Costa de Marfil",
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " and ") // «Bosnia & Herzegovina» (ufc.com birthplaces)
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve a nationality string to an ISO 3166-1 alpha-2 code (lowercase), or null. */
export function nationalityToCountryCode(nationality: string | null | undefined): string | null {
  if (!nationality) return null;
  const key = normalize(nationality);
  if (!key || key === "unknown" || key === "n/a" || key === "-") return null;
  return NAME_TO_ISO2[key] ?? null;
}

// Nombre del país en español (vía Intl.DisplayNames) resuelto desde la
// nacionalidad libre de la BD. Si no podemos mapear a un código ISO (o el
// código no tiene traducción, p.ej. "xk" Kosovo), devolvemos el texto original
// limpio; null solo cuando no hay nada presentable ("Unknown", vacío...).
const REGION_NAMES_ES = new Intl.DisplayNames(["es"], {
  type: "region",
  fallback: "none",
});

export function countryNameEs(nationality: string | null | undefined): string | null {
  const code = nationalityToCountryCode(nationality);
  if (code && NAMES_ES[code]) return NAMES_ES[code];
  if (code) {
    try {
      const name = REGION_NAMES_ES.of(code.toUpperCase());
      if (name) return name;
    } catch {
      // Código estructuralmente inválido: seguimos al fallback de texto libre.
    }
  }

  if (!nationality) return null;
  const trimmed = nationality.trim();
  if (!trimmed || normalize(trimmed) === "unknown") return null;
  return trimmed;
}

// Regions the flag table folds into their country: a birthplace that ends in
// one is NOT that country («Dagestan» is not «Rusia»), so it stays as it comes.
const SUBNATIONAL_ALIASES = new Set(["dagestan"]);

/**
 * The birthplace in Spanish, for the fighter page: ufc.com writes it as
 * «City, Region, Country» in English. Only the last part, when it is a country
 * we can name, is translated with countryNameEs (the same name the fight page
 * shows) and goes in brackets, as banderas.html draws it: «Atlanaul, Dagestan
 * (Rusia)». The city and region stay as they come. Null when there is nothing.
 */
export function birthPlaceEs(birthPlace: string | null | undefined): string | null {
  if (!birthPlace) return null;
  const parts = birthPlace
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const last = parts[parts.length - 1];
  if (SUBNATIONAL_ALIASES.has(normalize(last)) || !nationalityToCountryCode(last)) return parts.join(", ");
  const country = countryNameEs(last) ?? last;
  const place = parts.slice(0, -1).join(", ");
  return place ? `${place} (${country})` : country;
}

// ---------------------------------------------------------------- /fighters filter

/** One country, whatever its spelling in the base: the flag code, or the cleaned text. */
function countryKey(nationality: string): string {
  return nationalityToCountryCode(nationality) ?? normalize(nationality);
}

/**
 * The /fighters «Nacionalidad» options: one per country (the base has «USA»
 * and «United States»), labelled in Spanish and sorted by that label. The
 * value is a real value of the base, so a link with it keeps working.
 */
export function countryOptions(nationalities: readonly string[]): { value: string; label: string }[] {
  const groups = new Map<string, string[]>();
  for (const raw of nationalities) {
    if (!countryNameEs(raw)) continue;
    const key = countryKey(raw);
    groups.set(key, [...(groups.get(key) ?? []), raw]);
  }
  return [...groups.values()]
    .map((values) => {
      const value = [...values].sort()[0];
      return { value, label: countryNameEs(value) ?? value };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "es"));
}

/**
 * The option value the «Nacionalidad» select marks for `chosen`: the option of the same
 * country («United States» → «USA», its only option), or `chosen` as it comes.
 */
export function countryOptionValue(chosen: string, options: readonly { value: string }[]): string {
  if (!chosen) return chosen;
  const key = countryKey(chosen);
  return options.find((option) => countryKey(option.value) === key)?.value ?? chosen;
}

/** Every value of the base that is the same country as `chosen` (at least `chosen` itself). */
export function sameCountryValues(chosen: string, nationalities: readonly string[]): string[] {
  const key = countryKey(chosen);
  const same = nationalities.filter((raw) => countryKey(raw) === key);
  return same.includes(chosen) ? same : [chosen, ...same];
}

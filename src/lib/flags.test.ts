import { describe, expect, it } from "vitest";

import {
  birthPlaceEs,
  countryNameEs,
  countryOptionValue,
  countryOptions,
  nationalityToCountryCode,
  sameCountryValues,
} from "@/lib/flags";
import nacionalidades from "@/lib/__fixtures__/nacionalidades-fighters.json";

describe("nationalityToCountryCode", () => {
  it("resolves aliases and demonyms to ISO2 codes", () => {
    expect(nationalityToCountryCode("USA")).toBe("us");
    expect(nationalityToCountryCode("United States")).toBe("us");
    expect(nationalityToCountryCode("Irish")).toBe("ie");
    expect(nationalityToCountryCode("Dagestan")).toBe("ru");
  });

  it("returns null for missing, unknown or unmapped values", () => {
    expect(nationalityToCountryCode(null)).toBeNull();
    expect(nationalityToCountryCode("Unknown")).toBeNull();
    expect(nationalityToCountryCode("Atlantis")).toBeNull();
  });
});

describe("countryNameEs", () => {
  it("translates resolvable nationalities to Spanish country names", () => {
    expect(countryNameEs("USA")).toBe("Estados Unidos");
    expect(countryNameEs("Ireland")).toBe("Irlanda");
    expect(countryNameEs("Brazil")).toBe("Brasil");
  });

  it("falls back to the cleaned raw text when the country is unmapped", () => {
    expect(countryNameEs("Atlantis")).toBe("Atlantis");
    expect(countryNameEs("  Atlantis  ")).toBe("Atlantis");
  });

  it("returns null when there is nothing presentable", () => {
    expect(countryNameEs(null)).toBeNull();
    expect(countryNameEs(undefined)).toBeNull();
    expect(countryNameEs("")).toBeNull();
    expect(countryNameEs("Unknown")).toBeNull();
  });
});

// ficha-pais: the fighter page wrote «Lugar de nacimiento: Atlanaul, Dagestan,
// Russia» in English while the fight page already says «Rusia». Only the
// country (the last part) is translated; the city and region stay as they come.
describe("birthPlaceEs", () => {
  it("translates the country at the end and keeps city and region as they come", () => {
    // banderas (6-dic): the country in brackets, as banderas.html draws it
    expect(birthPlaceEs("Atlanaul, Dagestan, Russia")).toBe("Atlanaul, Dagestan (Rusia)");
    expect(birthPlaceEs("Atlanta, United States")).toBe("Atlanta (Estados Unidos)");
    expect(birthPlaceEs("Nova Bila, Bosnia & Herzegovina")).toBe("Nova Bila (Bosnia y Herzegovina)");
    expect(birthPlaceEs("Tbilisi, Georgia")).toBe("Tbilisi (Georgia)");
  });

  it("translates a birthplace that is only a country", () => {
    expect(birthPlaceEs("Brazil")).toBe("Brasil");
    expect(birthPlaceEs("South Korea")).toBe("Corea del Sur");
    expect(birthPlaceEs("Türkiye")).toBe("Turquía");
  });

  it("names the UK home nations, not the whole United Kingdom", () => {
    expect(birthPlaceEs("London, England")).toBe("London (Inglaterra)");
    expect(birthPlaceEs("Paisley, Scotland")).toBe("Paisley (Escocia)");
    expect(birthPlaceEs("Abergavenny, Wales")).toBe("Abergavenny (Gales)");
    expect(birthPlaceEs("Belfast, Northern Ireland")).toBe("Belfast (Irlanda del Norte)");
  });

  it("leaves a region that the flag table folds into a country as it comes", () => {
    // «dagestan» maps to the Russian flag, but Dagestan is not «Rusia».
    expect(birthPlaceEs("Dagestan")).toBe("Dagestan");
    expect(birthPlaceEs("Makhachkala, Dagestan")).toBe("Makhachkala, Dagestan");
  });

  it("keeps an unknown last part untouched and returns null when there is nothing", () => {
    expect(birthPlaceEs("Springfield, Atlantis")).toBe("Springfield, Atlantis");
    expect(birthPlaceEs("  Atlanaul ,  Dagestan , Russia ")).toBe("Atlanaul, Dagestan (Rusia)");
    expect(birthPlaceEs(null)).toBeNull();
    expect(birthPlaceEs("   ")).toBeNull();
  });
});

describe("nationalityToCountryCode: «&» in a country name", () => {
  it("reads «Bosnia & Herzegovina» as Bosnia and Herzegovina", () => {
    expect(nationalityToCountryCode("Bosnia & Herzegovina")).toBe("ba");
  });
});

// Nationalities and birthplaces in the base (6-dic) that had no alias, so the
// page left them in English: «Haiti», «Niger», «Solomon Islands»...
describe("countryNameEs: countries of the base that were left in English", () => {
  it("names them in Spanish", () => {
    expect(countryNameEs("Haiti")).toBe("Haití");
    expect(countryNameEs("Niger")).toBe("Níger");
    expect(countryNameEs("Solomon Islands")).toBe("Islas Salomón");
    expect(countryNameEs("Anguilla")).toBe("Anguila");
    expect(countryNameEs("Democratic Republic of Congo")).toBe("República Democrática del Congo");
    expect(countryNameEs("Cabo Verde")).toBe("Cabo Verde");
    expect(nationalityToCountryCode("Cabo Verde")).toBe("cv");
    expect(nationalityToCountryCode("Aruba")).toBe("aw");
  });
});

// banderas (the owner's choice in banderas.html, 6-dic): the flag and the
// country in Spanish on EVERY fighter, and England, Scotland, Wales and
// Northern Ireland each with its own flag and name, as the broadcast does.
describe("banderas: the 1105 countries in Spanish", () => {
  it("names every country of the 1105 card in Spanish", () => {
    const expected: Record<string, string> = {
      Azerbaijan: "Azerbaiyán",
      Brazil: "Brasil",
      England: "Inglaterra",
      Finland: "Finlandia",
      France: "Francia",
      Georgia: "Georgia",
      Germany: "Alemania",
      Ireland: "Irlanda",
      Kyrgyzstan: "Kirguistán",
      Moldova: "Moldavia",
      Nigeria: "Nigeria",
      Poland: "Polonia",
      Portugal: "Portugal",
      Russia: "Rusia",
      "South Korea": "Corea del Sur",
      Spain: "España",
      Ukraine: "Ucrania",
    };
    for (const [raw, es] of Object.entries(expected)) expect(countryNameEs(raw), raw).toBe(es);
  });
});

describe("banderas: the UK home nations, each with its flag and name", () => {
  it("gives each nation its own flagcdn code", () => {
    expect(nationalityToCountryCode("England")).toBe("gb-eng");
    expect(nationalityToCountryCode("English")).toBe("gb-eng");
    expect(nationalityToCountryCode("Scotland")).toBe("gb-sct");
    expect(nationalityToCountryCode("Wales")).toBe("gb-wls");
    expect(nationalityToCountryCode("Northern Ireland")).toBe("gb-nir");
    // the whole kingdom keeps the Union flag
    expect(nationalityToCountryCode("United Kingdom")).toBe("gb");
  });

  it("names each nation in Spanish (Intl.DisplayNames does not know these codes)", () => {
    expect(countryNameEs("England")).toBe("Inglaterra");
    expect(countryNameEs("Scotland")).toBe("Escocia");
    expect(countryNameEs("Wales")).toBe("Gales");
    expect(countryNameEs("Northern Ireland")).toBe("Irlanda del Norte");
    expect(countryNameEs("United Kingdom")).toBe("Reino Unido");
  });
});

describe("banderas: the countries flags.ts did not resolve or named badly", () => {
  it("resolves Hong Kong and gives short names where Intl's are long", () => {
    expect(nationalityToCountryCode("Hong Kong")).toBe("hk");
    expect(countryNameEs("Hong Kong")).toBe("Hong Kong");
    expect(countryNameEs("Palestine")).toBe("Palestina");
    expect(countryNameEs("Myanmar")).toBe("Myanmar");
    expect(countryNameEs("Ivory Coast")).toBe("Costa de Marfil");
  });

  it("every nationality in the base (6-dic) resolves to a flag", () => {
    const base = [
      "United States", "Brazil", "USA", "Canada", "Russia", "Japan", "Australia", "Mexico", "United Kingdom",
      "Poland", "France", "England", "China", "South Korea", "Sweden", "Ireland", "Peru", "Argentina", "Germany",
      "Ukraine", "Serbia", "Kazakhstan", "Georgia", "Netherlands", "New Zealand", "Italy", "Denmark", "Spain",
      "South Africa", "Armenia", "Croatia", "Kyrgyzstan", "Azerbaijan", "Venezuela", "Uzbekistan", "Cuba", "Belgium",
      "Colombia", "Wales", "Lithuania", "Romania", "Morocco", "Chile", "Türkiye", "Ecuador", "Nigeria", "Tajikistan",
      "Portugal", "Finland", "Czechia", "Afghanistan", "India", "Israel", "Jamaica", "Democratic Republic of Congo",
      "Scotland", "Moldova", "Slovakia", "Iran", "Norway", "Lebanon", "Albania", "Cameroon", "Switzerland",
      "Bulgaria", "Philippines", "Dominican Republic", "Vietnam", "Guam", "Mongolia", "Syria", "Iraq", "Zimbabwe",
      "Hungary", "Belarus", "Paraguay", "Austria", "Bolivia", "Bahrain", "Jordan", "United Arab Emirates", "Korea",
      "Indonesia", "Palestine", "Bosnia & Herzegovina", "Niger", "Panama", "Democratic Republic of the Congo",
      "Macedonia", "Suriname", "Cabo Verde", "Costa Rica", "Tunisia", "Aruba", "Hong Kong", "Uganda", "Montenegro",
      "Cyprus", "Solomon Islands", "Myanmar", "Luxembourg", "Nicaragua", "Haiti", "Guyana", "Thailand", "Egypt",
      "Greece", "Iceland", "Bahamas", "El Salvador", "Anguilla", "Singapore", "Ghana",
    ];
    expect(base.filter((n) => nationalityToCountryCode(n) == null)).toEqual([]);
  });
});

describe("banderas: the /fighters filter lists each country once, in Spanish", () => {
  it("joins «USA» and «United States», sorts by the Spanish name and keeps unknown text", () => {
    const options = countryOptions(["United States", "USA", "Brazil", "England", "Atlantis", "Austria"]);
    expect(options.map((o) => o.label)).toEqual(["Atlantis", "Austria", "Brasil", "Estados Unidos", "Inglaterra"]);
    // one value per country, a real value of the base (old links keep working)
    expect(options.find((o) => o.label === "Estados Unidos")?.value).toBe("USA");
  });

  // banderas review (6-dic): /fighters?nationality=United%20States filtered, but the select said «Todas»:
  // the only option for the country is «USA». The select marks the option of the same country.
  it("marks the option of the chosen country, whatever its spelling", () => {
    const options = countryOptions(["United States", "USA", "South Korea", "Korea", "Brazil"]);
    expect(countryOptionValue("United States", options)).toBe("USA");
    expect(countryOptionValue("USA", options)).toBe("USA");
    expect(countryOptionValue("South Korea", options)).toBe("Korea");
    expect(countryOptionValue("Brazil", options)).toBe("Brazil");
    // nothing chosen, or a country that is not in the list: as it comes
    expect(countryOptionValue("", options)).toBe("");
    expect(countryOptionValue("Atlantis", options)).toBe("Atlantis");
  });

  it("expands a chosen value to every spelling of that country in the base", () => {
    const raw = ["United States", "USA", "Brazil", "England", "United Kingdom"];
    expect(sameCountryValues("USA", raw).sort()).toEqual(["USA", "United States"]);
    expect(sameCountryValues("United States", raw).sort()).toEqual(["USA", "United States"]);
    // England is not the United Kingdom any more
    expect(sameCountryValues("England", raw)).toEqual(["England"]);
    // a value not in the base still filters by itself
    expect(sameCountryValues("Atlantis", raw)).toEqual(["Atlantis"]);
  });
});

// [banderas] (7-dic): every distinct `fighters.nationality` of the base
// (read-only SELECT on 7-dic-2026: 113 values, 2,748 of 2,904 fighters), frozen
// in __fixtures__/nacionalidades-fighters.json with the flag code and the
// Spanish name each one must get (all 110 codes checked against flagcdn that
// day: 200 and an SVG). A new spelling in the base that is not in the table
// would show no flag and its English text: re-export the fixture when the base
// grows and this test says which one is missing.
//
// Decisions, on purpose and not gaps:
// - England, Scotland and Wales keep their own flag (gb-eng, gb-sct, gb-wls)
//   and name, as the broadcast does (the owner, 6-dic); «United Kingdom» is
//   the Union Jack. Northern Ireland is in the table (gb-nir) though no
//   fighter has it yet.
// - «Korea» is South Korea (every UFC fighter under it is); «Macedonia» is
//   North Macedonia; Guam, Hong Kong, Aruba, Anguilla and Palestine are
//   territories with a flag of their own on flagcdn and in the broadcast.
describe("every nationality in the fighters table (7-dic-2026)", () => {
  const rows = nacionalidades.rows;

  it("the fixture is the whole base of that day", () => {
    expect(rows).toHaveLength(113);
    expect(rows.reduce((sum, row) => sum + row.fighters, 0)).toBe(nacionalidades.withNationality);
  });

  it.each(rows.map((row) => [row.nationality, row.code, row.es] as const))(
    "%s → flag %s, «%s»",
    (nationality, code, es) => {
      expect(nationalityToCountryCode(nationality)).toBe(code);
      expect(code).toMatch(/^[a-z]{2}(-[a-z]{3})?$/);
      expect(countryNameEs(nationality)).toBe(es);
    },
  );

  it("the home nations keep their own flag and Spanish name", () => {
    expect(countryNameEs("England")).toBe("Inglaterra");
    expect(nationalityToCountryCode("England")).toBe("gb-eng");
    expect(nationalityToCountryCode("Scotland")).toBe("gb-sct");
    expect(nationalityToCountryCode("Wales")).toBe("gb-wls");
    expect(nationalityToCountryCode("United Kingdom")).toBe("gb");
    expect(countryNameEs("United Kingdom")).toBe("Reino Unido");
  });
});

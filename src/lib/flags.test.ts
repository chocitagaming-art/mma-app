import { describe, expect, it } from "vitest";

import { birthPlaceEs, countryNameEs, nationalityToCountryCode } from "@/lib/flags";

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
    expect(birthPlaceEs("Atlanaul, Dagestan, Russia")).toBe("Atlanaul, Dagestan, Rusia");
    expect(birthPlaceEs("Atlanta, United States")).toBe("Atlanta, Estados Unidos");
    expect(birthPlaceEs("Nova Bila, Bosnia & Herzegovina")).toBe("Nova Bila, Bosnia y Herzegovina");
    expect(birthPlaceEs("Tbilisi, Georgia")).toBe("Tbilisi, Georgia");
  });

  it("translates a birthplace that is only a country", () => {
    expect(birthPlaceEs("Brazil")).toBe("Brasil");
    expect(birthPlaceEs("South Korea")).toBe("Corea del Sur");
    expect(birthPlaceEs("Türkiye")).toBe("Turquía");
  });

  it("names the UK home nations, not the whole United Kingdom", () => {
    expect(birthPlaceEs("London, England")).toBe("London, Inglaterra");
    expect(birthPlaceEs("Paisley, Scotland")).toBe("Paisley, Escocia");
    expect(birthPlaceEs("Abergavenny, Wales")).toBe("Abergavenny, Gales");
    expect(birthPlaceEs("Belfast, Northern Ireland")).toBe("Belfast, Irlanda del Norte");
  });

  it("leaves a region that the flag table folds into a country as it comes", () => {
    // «dagestan» maps to the Russian flag, but Dagestan is not «Rusia».
    expect(birthPlaceEs("Dagestan")).toBe("Dagestan");
    expect(birthPlaceEs("Makhachkala, Dagestan")).toBe("Makhachkala, Dagestan");
  });

  it("keeps an unknown last part untouched and returns null when there is nothing", () => {
    expect(birthPlaceEs("Springfield, Atlantis")).toBe("Springfield, Atlantis");
    expect(birthPlaceEs("  Atlanaul ,  Dagestan , Russia ")).toBe("Atlanaul, Dagestan, Rusia");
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

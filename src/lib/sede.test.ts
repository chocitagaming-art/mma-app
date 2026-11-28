import { describe, expect, it } from "vitest";

import { ciudadDeLaSede } from "@/lib/sede";

// «Sedes en español» (remodelación s22, DESIGN §17): the header strip and the
// footer say «Riad», not «The Venue» nor «Riyadh».
describe("ciudadDeLaSede", () => {
  it.each([
    ["The Venue, Riyadh, Saudi Arabia", "Riad"],
    ["UFC APEX, Las Vegas, Nevada, United States", "Las Vegas"],
    ["T-Mobile Arena, Las Vegas, NV", "Las Vegas"],
    ["Etihad Arena, Abu Dhabi, United Arab Emirates", "Abu Dabi"],
    ["Accor Arena, Paris, France", "París"],
    ["O2 Arena, London, England", "Londres"],
    ["Madison Square Garden, New York, New York", "Nueva York"],
    ["Arena CDMX, Mexico City, Mexico", "Ciudad de México"],
    ["Lusail, Doha, Qatar", "Doha"],
    ["Rogers Place, Edmonton, Alberta, Canada", "Edmonton"],
  ])("%s → %s", (location, city) => {
    expect(ciudadDeLaSede(location)).toBe(city);
  });

  it("a city with no venue in front stays as it is", () => {
    expect(ciudadDeLaSede("Nashville, Tennessee, United States")).toBe("Nashville");
  });

  it("no location → null", () => {
    expect(ciudadDeLaSede(null)).toBeNull();
    expect(ciudadDeLaSede("  ")).toBeNull();
  });
});

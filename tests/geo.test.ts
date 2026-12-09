import { describe, expect, it } from "vitest";
import { formatUsLocation, photonToLocation } from "@/lib/geo/photon";
import { formatDriveTime, isGeoPoint, METERS_TO_MILES } from "@/lib/geo/types";
import { stateCode } from "@/lib/geo/us-states";
import { estimateDaysFromHours } from "@/lib/calc/route-viability";

const feature = (props: Record<string, string>, coords: [number, number] = [-96.797, 32.7767]) => ({
  geometry: { coordinates: coords },
  properties: props,
});

describe("Photon → local americano", () => {
  it("formata cidade com sigla do estado e CEP", () => {
    const loc = photonToLocation(feature({ name: "Dallas", type: "city", state: "Texas", countrycode: "US", postcode: "75201" }));
    expect(loc).toMatchObject({ label: "Dallas, TX (75201)", city: "Dallas", state: "TX", lat: 32.7767, lon: -96.797 });
  });

  it("endereço usa a cidade do endereço e mostra a rua na linha secundária", () => {
    const loc = photonToLocation(
      feature({ name: "Port of Los Angeles", type: "house", street: "Harbor Blvd", housenumber: "425", city: "San Pedro", state: "California", countrycode: "US", postcode: "90731" }),
    );
    expect(loc?.label).toBe("San Pedro, CA (90731)");
    expect(loc?.detail).toBe("Port of Los Angeles · 425 Harbor Blvd");
  });

  it("descarta resultados fora dos EUA ou sem estado reconhecido", () => {
    expect(photonToLocation(feature({ name: "Toronto", type: "city", state: "Ontario", countrycode: "CA" }))).toBeNull();
    expect(photonToLocation(feature({ name: "X", type: "city", countrycode: "US" }))).toBeNull();
  });

  it("CEP com vários valores usa o primeiro e cidade sem CEP fica sem parênteses", () => {
    expect(formatUsLocation("Chicago", "IL", "60601;60602")).toBe("Chicago, IL (60601)");
    expect(formatUsLocation("Chicago", "IL")).toBe("Chicago, IL");
  });

  it("converte nome do estado para sigla", () => {
    expect(stateCode("New Mexico")).toBe("NM");
    expect(stateCode("TX")).toBe("TX");
    expect(stateCode("Atlantis")).toBeNull();
  });
});

describe("distância e tempo", () => {
  it("metros para milhas", () => {
    // Dallas → Chicago pelo OSRM: 1.555.252,9 m
    expect(Math.round(1555252.9 * METERS_TO_MILES * 10) / 10).toBe(966.4);
  });

  it("formata horas de direção", () => {
    expect(formatDriveTime(17.01)).toBe("17 h 01 min");
    expect(formatDriveTime(0.5)).toBe("30 min");
  });

  it("dias de viagem pelo limite de 11 h/dia do HOS", () => {
    expect(estimateDaysFromHours(5.5)).toBe(1);
    expect(estimateDaysFromHours(17)).toBe(2);
    expect(estimateDaysFromHours(23)).toBe(2.5);
  });

  it("valida coordenadas", () => {
    expect(isGeoPoint({ lat: 32.7, lon: -96.8 })).toBe(true);
    expect(isGeoPoint({ lat: 120, lon: 0 })).toBe(false);
    expect(isGeoPoint(null)).toBe(false);
  });
});

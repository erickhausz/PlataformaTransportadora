/**
 * Gera src/data/us-cities.json a partir do dump da GeoNames (CC BY 4.0).
 *
 *   curl -O https://download.geonames.org/export/dump/cities5000.zip && unzip cities5000.zip
 *   node scripts/build-us-cities.mjs ./cities5000.txt
 *
 * Formato compacto: [nome, estado, lat, lng, população]. Inclui portos e terminais
 * de contêiner que não aparecem como cidade, usados em drayage.
 */
import { readFileSync, writeFileSync } from "node:fs";

const input = process.argv[2];
if (!input) throw new Error("Uso: node scripts/build-us-cities.mjs <cities5000.txt>");

const best = new Map();
for (const line of readFileSync(input, "utf8").split("\n")) {
  const c = line.split("\t");
  if (c[8] !== "US" || !c[10] || c[10].length !== 2) continue;
  const [name, state, lat, lng, pop] = [c[1], c[10], Number(c[4]), Number(c[5]), Number(c[14])];
  const key = `${name}|${state}`;
  // Nomes repetidos no mesmo estado: fica o mais populoso
  if (!best.has(key) || best.get(key)[4] < pop) best.set(key, [name, state, Math.round(lat * 1e4) / 1e4, Math.round(lng * 1e4) / 1e4, pop]);
}

// Portos entram com peso de cidade média: aparecem na busca sem passar na frente das capitais
const PORTS = [
  ["Los Angeles Port", "CA", 33.7361, -118.2639],
  ["Long Beach Port", "CA", 33.7542, -118.2165],
  ["Oakland Port", "CA", 37.7955, -122.2794],
  ["Seattle Port", "WA", 47.5801, -122.3505],
  ["Tacoma Port", "WA", 47.2675, -122.4153],
  ["Houston Port (Barbours Cut)", "TX", 29.6837, -95.0049],
  ["Savannah Port (Garden City)", "GA", 32.1253, -81.1427],
  ["Charleston Port", "SC", 32.8442, -79.9283],
  ["Norfolk Port (NIT)", "VA", 36.9329, -76.3283],
  ["Baltimore Port (Seagirt)", "MD", 39.2531, -76.5496],
  ["Newark / Elizabeth Port", "NJ", 40.6867, -74.1573],
  ["Miami Port", "FL", 25.7744, -80.1735],
  ["Jacksonville Port (JAXPORT)", "FL", 30.4024, -81.5559],
  ["New Orleans Port", "LA", 29.9238, -90.0573],
  ["Mobile Port", "AL", 30.6953, -88.0392],
  ["Laredo (World Trade Bridge)", "TX", 27.5978, -99.5361],
];
for (const [name, state, lat, lng] of PORTS) best.set(`${name}|${state}`, [name, state, lat, lng, 150_000]);

const rows = [...best.values()].sort((a, b) => b[4] - a[4]);
writeFileSync(new URL("../src/data/us-cities.json", import.meta.url), JSON.stringify(rows));
console.log(`✔ ${rows.length} locais gravados em src/data/us-cities.json`);

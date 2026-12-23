/**
 * Rebuilds src/lib/training/data/cities.json, the list the sync names a
 * session's town from. Source: GeoNames (CC BY 4.0), by way of the
 * `all-the-cities` package, which is not a dependency:
 *
 *   npm i --no-save all-the-cities && node scripts/build-cities.mjs
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const cities = createRequire(import.meta.url)("all-the-cities");
const MIN_POPULATION = 15_000;
// PPLX is a district of a bigger place.
const rows = cities
  .filter((c) => c.featureCode !== "PPLX" && c.population >= MIN_POPULATION)
  .map((c) => [
    c.name,
    c.country,
    c.country === "US" ? c.adminCode : "",
    Math.round(c.loc.coordinates[1] * 1000) / 1000,
    Math.round(c.loc.coordinates[0] * 1000) / 1000,
    c.population,
  ]);
writeFileSync(new URL("../src/lib/training/data/cities.json", import.meta.url), `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
console.log(`${rows.length} places`);

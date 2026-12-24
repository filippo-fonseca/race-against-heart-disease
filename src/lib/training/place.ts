/**
 * The town a session started in, for its card. Looked up offline, so his
 * coordinates are never sent to a geocoder, and never finer than a town.
 */

/** [name, country code, US state or "", lat, lng, population] */
type City = [string, string, string, number, number, number];

/** Farther than this from any town on the list, the card names no place. */
const MAX_KM = 25;

export async function placeName([lat, lng]: [number, number]): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const cities = (await import("./data/cities.json")).default as unknown as City[];
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  let best: City | null = null;
  let bestScore = Infinity;
  for (const c of cities) {
    const km = Math.hypot((c[3] - lat) * 111.32, (c[4] - lng) * kx);
    if (km > MAX_KM) continue;
    // Nearest, leaning towards the bigger place: a city's edge is still the city.
    const score = km / c[5] ** 0.25;
    if (score < bestScore) {
      best = c;
      bestScore = score;
    }
  }
  if (!best) return null;
  const [name, country, state] = best;
  return `${name}, ${state || new Intl.DisplayNames("en", { type: "region" }).of(country)}`;
}

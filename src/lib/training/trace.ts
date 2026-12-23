/**
 * Turns Strava's second-by-second streams into the two small drawings a
 * session card shows: the route, and one marquee graph picked by
 * sport (swim: pace per 100 m, run: pace per km, bike and lift: heart rate).
 * Pure, so the privacy trim and the maths can be tested.
 */

import { mercator } from "./map";
import type { ActivityTrace, SportBucket, TraceGraph, TraceRoute } from "./types";

/** Bump when the output changes; the sync rebuilds rows with an older version. */
export const TRACE_VERSION = 2;

/** Everything this close to the area where a session started or ended is left off the map. */
export const HIDE_RADIUS_M = 500;
/** Side of the fixed squares that stand in for the exact start and end. */
const HIDE_SQUARE_M = 500;
const M_PER_DEG = 111_320;
/** A shorter piece than this between two cuts is a scrap, not a route. */
const MIN_PART_M = 300;
/** With less than this left after the trim, there is no map. */
const MIN_ROUTE_M = 600;
/** Most points kept in one route. */
const ROUTE_POINTS = 180;
/** Long side of the box a route is scaled into. */
const ROUTE_BOX = 100;
/** Points in a heart-rate or run-pace line. */
const LINE_POINTS = 60;

/** A gap between heart-rate samples longer than this is a pause or a hole in the recording. */
const HR_GAP_SEC = 30;
/** A swim lap quicker than this share of the median pace is a miscount, not swimming. */
const MIN_SWIM_PACE = 0.8;
/** Slower than this is standing still, for run pace. */
const MIN_RUN_MPS = 0.8;
const MAX_RUN_MPS = 9;

/** Strava's streams, by key (`key_by_type=true`), reduced to their data. */
export interface Streams {
  time?: number[];
  distance?: number[];
  heartrate?: (number | null)[];
  latlng?: [number, number][];
}

/** The parts of a Strava lap a swim needs: metres and seconds, rests excluded. */
export interface SwimLap {
  distance: number;
  moving_time: number;
}

interface Pt {
  x: number;
  y: number;
}

/** Metres east and north, on a plane that is true near the given latitude. */
const metres = (lat: number, lng: number, near: number): Pt => ({
  x: lng * M_PER_DEG * Math.cos((near * Math.PI) / 180),
  y: lat * M_PER_DEG,
});

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Whether a point is too close to where a session started or ended. The
 * distance is measured from the fixed map square the spot falls in, not from
 * the spot itself: lines that all stop on a circle give away its centre, and
 * these only give away the square. Every session from the same place hides the
 * same area, so comparing routes adds nothing.
 */
function hiddenAround([lat, lng]: [number, number]): (p: [number, number]) => boolean {
  const row = Math.floor((lat * M_PER_DEG) / HIDE_SQUARE_M);
  const near = ((row + 0.5) * HIDE_SQUARE_M) / M_PER_DEG;
  const x0 = Math.floor(metres(lat, lng, near).x / HIDE_SQUARE_M) * HIDE_SQUARE_M;
  const y0 = row * HIDE_SQUARE_M;
  return (p) => {
    const { x, y } = metres(p[0], p[1], near);
    const dx = Math.max(x0 - x, 0, x - x0 - HIDE_SQUARE_M);
    const dy = Math.max(y0 - y, 0, y - y0 - HIDE_SQUARE_M);
    return Math.hypot(dx, dy) <= HIDE_RADIUS_M;
  };
}

/**
 * The route as it can be published over a street map. Strava hands the owner
 * the whole track, hidden zones included, so the trim happens here: every
 * point near the start or the end goes, wherever in the session it falls (laps
 * pass the front door too), which can split the line into parts. Scraps left
 * between two cuts go too.
 */
export function buildRoute(latlng: [number, number][] | undefined): TraceRoute | null {
  const clean = (latlng ?? []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (clean.length < 2) return null;
  const nearStart = hiddenAround(clean[0]);
  const nearEnd = hiddenAround(clean[clean.length - 1]);
  // Metres to measure by, and the same points on the world map to draw by.
  const pts = clean.map((p) => ({ ...metres(p[0], p[1], clean[0][0]), map: mercator(p[0], p[1]) }));

  let parts: (typeof pts)[] = [];
  let part: typeof pts = [];
  const close = () => {
    if (part.length > 1) parts.push(part);
    part = [];
  };
  clean.forEach((p, i) => {
    if (nearStart(p) || nearEnd(p)) close();
    else part.push(pts[i]);
  });
  close();
  const lengthOf = (ps: Pt[]) => ps.slice(1).reduce((m, p, i) => m + dist(ps[i], p), 0);
  parts = parts.filter((ps) => lengthOf(ps) >= MIN_PART_M);

  const length = parts.reduce((n, ps) => n + lengthOf(ps), 0);
  if (length < MIN_ROUTE_M) return null;

  // Thin to evenly spaced points, always keeping each part's ends.
  const step = length / ROUTE_POINTS;
  const thinned = parts.map((ps) => {
    const out = [ps[0]];
    let run = 0;
    for (let i = 1; i < ps.length; i++) {
      run += dist(ps[i - 1], ps[i]);
      if (run >= step || i === ps.length - 1) {
        out.push(ps[i]);
        run = 0;
      }
    }
    return out;
  });

  const all = thinned.flat().map((p) => p.map);
  const minX = Math.min(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const w = Math.max(...all.map((p) => p.x)) - minX;
  const h = Math.max(...all.map((p) => p.y)) - minY;
  const unit = Math.max(w, h) / ROUTE_BOX;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const path = thinned
    .map((ps) => ps.map(({ map }, i) => `${i === 0 ? "M" : "L"}${r1((map.x - minX) / unit)} ${r1((map.y - minY) / unit)}`).join(""))
    .join("");
  // Eight decimals is under half a metre.
  const at: TraceRoute["at"] = [Number(minX.toFixed(8)), Number(minY.toFixed(8)), Number(unit.toPrecision(6))];
  return { path, w: r1(w / unit), h: r1(h / unit), at };
}

/**
 * Seconds per 100 m for each 100 m swum, from Strava's laps. The per-second
 * stream is no use here: the watch adds a pool length in a lump when it
 * notices one, while a lap's distance and moving time cover the whole set and
 * leave out the rests. A lap far faster than the rest of the swim is a
 * miscounted length, so it is left out.
 */
function swimPace(laps: SwimLap[]): TraceGraph | null {
  const real = laps.filter((l) => l.distance > 0 && l.moving_time > 0);
  const total = real.reduce((n, l) => n + l.distance, 0);
  const pace = (l: SwimLap) => l.moving_time / l.distance;
  let seen = 0;
  const median = real.slice().sort((a, b) => pace(a) - pace(b)).find((l) => (seen += l.distance) >= total / 2);
  if (!median) return null;

  const values: number[] = [];
  let d = 0;
  let t = 0;
  for (const lap of real) {
    if (pace(lap) < pace(median) * MIN_SWIM_PACE) continue;
    let left = lap.distance;
    while (left > 0) {
      const take = Math.min(left, 100 - d);
      d += take;
      t += take * pace(lap);
      left -= take;
      if (d >= 100) {
        values.push(Math.round(t));
        d = 0;
        t = 0;
      }
    }
  }
  // A last stretch counts when it is at least half of a hundred.
  if (d >= 50) values.push(Math.round((t / d) * 100));
  return values.length > 1 ? { kind: "swim-pace", values, span: values.length * 100 } : null;
}

/** Seconds per km along the run, in equal stretches of distance, without the stops. */
function runPace(time: number[], distance: number[]): TraceGraph | null {
  const steps: { d: number; t: number }[] = [];
  let total = 0;
  for (let i = 1; i < time.length; i++) {
    const dt = time[i] - time[i - 1];
    const dd = distance[i] - distance[i - 1];
    if (dt <= 0 || dd <= 0 || dd / dt < MIN_RUN_MPS || dd / dt > MAX_RUN_MPS) continue;
    steps.push({ d: dd, t: dt });
    total += dd;
  }
  // At least 50 m a point, so GPS noise does not draw the line.
  const n = Math.min(LINE_POINTS, Math.floor(total / 50));
  if (n < 4) return null;
  const bins = Array.from({ length: n }, () => ({ d: 0, t: 0 }));
  let at = 0;
  for (const s of steps) {
    const bin = bins[Math.min(n - 1, Math.floor((at / total) * n))];
    bin.d += s.d;
    bin.t += s.t;
    at += s.d;
  }
  // Each point averages itself with its neighbours.
  const values = bins.map((_, i) => {
    const near = bins.slice(Math.max(0, i - 1), i + 2);
    const d = near.reduce((m, b) => m + b.d, 0);
    const t = near.reduce((m, b) => m + b.t, 0);
    return d > 0 ? Math.round((t / d) * 1000) : 0;
  });
  return values.every((v) => v > 0) ? { kind: "run-pace", values, span: Math.round(total) } : null;
}

/** Beats per minute over the session, in equal stretches of recorded time. */
function heartRate(time: number[], hr: (number | null)[]): TraceGraph | null {
  const samples: { at: number; bpm: number }[] = [];
  let at = 0;
  for (let i = 0; i < Math.min(time.length, hr.length); i++) {
    // A long gap is a pause or a hole in the recording; it takes no room on the axis.
    if (i > 0) at += Math.min(Math.max(0, time[i] - time[i - 1]), HR_GAP_SEC);
    const bpm = hr[i];
    if (bpm && bpm > 30 && bpm < 240) samples.push({ at, bpm });
  }
  const n = Math.min(LINE_POINTS, Math.floor(at / 20), samples.length);
  if (n < 4) return null;
  const bins = Array.from({ length: n }, () => ({ sum: 0, n: 0 }));
  for (const s of samples) {
    const bin = bins[Math.min(n - 1, Math.floor((s.at / at) * n))];
    bin.sum += s.bpm;
    bin.n++;
  }
  const values: number[] = [];
  for (const b of bins) values.push(b.n > 0 ? Math.round(b.sum / b.n) : (values.at(-1) ?? 0));
  // Nothing recorded at the very start: begin at the first real reading.
  const first = values.find((v) => v > 0) ?? 0;
  return { kind: "hr", values: values.map((v) => v || first), span: Math.round(at) };
}

/** The route and the marquee graph for one session. Either can be null (a manual entry has neither). */
export function buildTrace(sport: SportBucket, streams: Streams, laps: SwimLap[] = []): ActivityTrace {
  const { time = [], distance = [], heartrate = [], latlng } = streams;
  const moved = time.length > 1 && distance.length === time.length;
  let graph: TraceGraph | null = null;
  if (sport === "swim") graph = swimPace(laps);
  else if (sport === "run" && moved) graph = runPace(time, distance);
  // Rides and lifts lead with heart rate; so does a swim or run with no pace to show.
  if (!graph) graph = heartRate(time, heartrate);
  return { route: sport === "bike" || sport === "run" ? buildRoute(latlng) : null, graph };
}

/** An old or hand-edited row must not break the page. */
export function parseTrace(raw: unknown): ActivityTrace | null {
  if (!raw || typeof raw !== "object") return null;
  const { route, graph, place } = raw as Partial<ActivityTrace>;
  const okAt = Array.isArray(route?.at) && route.at.length === 3 && route.at.every(Number.isFinite) && route.at[2] > 0;
  const okRoute =
    route && /^[ML\d. ]+$/.test(route.path) && route.w >= 0 && route.h >= 0 ? { ...route, at: okAt ? route.at : undefined } : null;
  const okPlace = typeof place === "string" && place ? place : null;
  const okGraph = graph && Array.isArray(graph.values) && graph.values.length > 1 && graph.values.every(Number.isFinite) ? graph : null;
  return okRoute || okGraph || okPlace ? { route: okRoute, graph: okGraph, place: okPlace } : null;
}

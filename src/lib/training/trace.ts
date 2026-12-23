/**
 * Turns Strava's second-by-second streams into the two small drawings a
 * session card shows: the shape of the route, and one marquee graph picked by
 * sport (swim: pace per 100 m, run: pace per km, bike and lift: heart rate).
 * Pure, so the privacy trim and the maths can be tested.
 */

import type { ActivityTrace, SportBucket, TraceGraph, TraceRoute } from "./types";

/** Bump when the output changes; the sync rebuilds rows with an older version. */
export const TRACE_VERSION = 1;

/** Everything this close to where a session started or ended is left off the map. */
export const HIDE_RADIUS_M = 500;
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

/** Local metres east and north of the first point. Fine at the scale of a ride. */
function project(latlng: [number, number][]): Pt[] {
  const [lat0, lng0] = latlng[0];
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  return latlng.map(([lat, lng]) => ({ x: (lng - lng0) * kx, y: (lat - lat0) * 111_320 }));
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The route's shape, safe to publish. Strava hands the owner the whole track,
 * hidden zones included, so the trim happens here: every point within
 * HIDE_RADIUS_M of the start or the end goes, wherever in the session it
 * falls (laps pass the front door too), which can split the line into parts.
 * What is left is scaled into a box with no coordinates, scale or place.
 */
export function buildRoute(latlng: [number, number][] | undefined): TraceRoute | null {
  const clean = (latlng ?? []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (clean.length < 2) return null;
  const pts = project(clean);
  const start = pts[0];
  const end = pts[pts.length - 1];

  const parts: Pt[][] = [];
  let part: Pt[] = [];
  const close = () => {
    if (part.length > 1) parts.push(part);
    part = [];
  };
  for (const p of pts) {
    if (dist(p, start) <= HIDE_RADIUS_M || dist(p, end) <= HIDE_RADIUS_M) close();
    else part.push(p);
  }
  close();

  const length = parts.reduce((n, ps) => n + ps.slice(1).reduce((m, p, i) => m + dist(ps[i], p), 0), 0);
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

  const all = thinned.flat();
  const minX = Math.min(...all.map((p) => p.x));
  const maxY = Math.max(...all.map((p) => p.y));
  const w = Math.max(...all.map((p) => p.x)) - minX;
  const h = maxY - Math.min(...all.map((p) => p.y));
  const k = ROUTE_BOX / Math.max(w, h, 1);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const path = thinned
    .map((ps) => ps.map((p, i) => `${i === 0 ? "M" : "L"}${r1((p.x - minX) * k)} ${r1((maxY - p.y) * k)}`).join(""))
    .join("");
  return { path, w: r1(w * k), h: r1(h * k) };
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

/** The route shape and the marquee graph for one session. Either can be null (a manual entry has neither). */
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
  const { route, graph } = raw as Partial<ActivityTrace>;
  const okRoute = route && /^[ML\d. ]+$/.test(route.path) && route.w >= 0 && route.h >= 0 ? route : null;
  const okGraph = graph && Array.isArray(graph.values) && graph.values.length > 1 && graph.values.every(Number.isFinite) ? graph : null;
  return okRoute || okGraph ? { route: okRoute, graph: okGraph } : null;
}

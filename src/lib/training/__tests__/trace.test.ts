import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { leadSession } from "../../../components/training/skyline";
import type { AthleteRow } from "../db";
import { syncActivity } from "../sync";
import { mapFrame, mercator } from "../map";
import { placeName } from "../place";
import { buildRoute, buildTrace, parseTrace } from "../trace";
import { fakeBackend, pointDbAtFakeSupabase, stravaDetail, type FakeBackend } from "./fake-backend";
import { activity } from "./fixtures";

const M = 1 / 111_320; // one metre of latitude, at the equator

/** A straight line north and back south, one point every 10 m. */
function outAndBack(metres: number): [number, number][] {
  const out: [number, number][] = [];
  for (let m = 0; m <= metres; m += 10) out.push([m * M, 0]);
  return [...out, ...out.slice(0, -1).reverse()];
}

test("a route loses everything near its start and end", () => {
  const route = buildRoute(outAndBack(2000))!;
  assert.ok(route);
  // 2000 m out, minus the 500 m square it starts in and 500 m around that: the 1000 m left fill the box.
  assert.equal(route.h, 100);
  assert.equal(route.w, 0);
  assert.match(route.path, /^[ML\d. ]+$/);
  assert.equal(route.path.match(/M/g)!.length, 1);
});

test("starts a few doors apart hide the same area, so routes cannot be compared to find the door", () => {
  const south = (r: { at?: number[]; h: number }) => r.at![1] + r.h * r.at![2];
  const from = (m: number) => buildRoute(outAndBack(3000).filter(([lat]) => lat >= m * M))!;
  // The southern end of the line is the same wherever in the square the session began (points are 10 m apart).
  assert.ok(Math.abs(south(from(0)) - south(from(120))) < 12 / 40_075_000);
  assert.ok(Math.abs(south(from(0)) - south(from(450))) < 12 / 40_075_000);
  // And it is never closer than 500 m to the start.
  assert.ok(mercator(450 * M, 0).y - south(from(450)) > 500 / 40_075_000);
});

test("a scrap left between two cuts is dropped", () => {
  // Starts 1700 m from where it ends: 200 m of line is left between the two hidden areas.
  const line = Array.from({ length: 171 }, (_, i): [number, number] => [i * 10 * M, 0]);
  const far = Array.from({ length: 200 }, (_, i): [number, number] => [0, i * 10 * M]);
  assert.equal(buildRoute([...line].reverse()), null);
  const route = buildRoute([...line.slice().reverse(), ...far, ...far.slice().reverse()])!;
  assert.equal(route.path.match(/M/g)!.length, 1);
});

test("the map frame holds the whole route and is covered by tiles", () => {
  const route = buildRoute(outAndBack(4000))!;
  const { tiles, viewBox } = mapFrame(route, 4 / 3, 280)!;
  const [x, y, w, h] = viewBox.split(" ").map(Number);
  assert.ok(x < 0 && y < 0 && x + w > route.w && y + h > route.h);
  assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0 && Math.max(...tiles.map((t) => t.left + t.width)) >= 100);
  assert.ok(Math.min(...tiles.map((t) => t.top)) <= 0 && Math.max(...tiles.map((t) => t.top + t.height)) >= 100);
  assert.ok(tiles.length <= 16, `${tiles.length} tiles`);
  assert.equal(mapFrame({ ...route, at: undefined }, 4 / 3, 280), null);
});

test("places are towns, and nowhere near one is no place", async () => {
  assert.equal(await placeName([29.3, -94.8]), "Galveston, TX");
  assert.equal(await placeName([41.9, 12.5]), "Rome, Italy");
  assert.equal(await placeName([0, -30]), null);
});

test("passing the start again mid-session is hidden too, splitting the line", () => {
  const north = outAndBack(2000);
  const south = outAndBack(2000).map(([lat, lng]): [number, number] => [-lat, lng]);
  const route = buildRoute([...north, ...south])!;
  assert.equal(route.path.match(/M/g)!.length, 2);
  // The gap in the middle is the hidden 500 m to the south, and the square and 500 m to the north: 1500 of 4000 m.
  const ys = [...route.path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(ys.every((y) => y <= 25.5 || y >= 62), "nothing is drawn around the start");
});

test("a session that never leaves the hidden radius has no map", () => {
  assert.equal(buildRoute(outAndBack(450)), null);
  assert.equal(buildRoute([]), null);
  assert.equal(buildRoute(undefined), null);
});

const laps = (...ls: [number, number][]) => ls.map(([distance, moving_time]) => ({ distance, moving_time }));

test("swim pace is per 100 m of the laps, spread over laps of any length", () => {
  const g = buildTrace("swim", {}, laps([200, 230], [50, 50], [0, 9], [50, 54], [150, 180])).graph!;
  assert.equal(g.kind, "swim-pace");
  assert.deepEqual(g.values, [115, 115, 104, 120, 120]);
  assert.equal(g.span, 500);
});

test("a miscounted lap does not count as fast swimming", () => {
  const g = buildTrace("swim", {}, laps([200, 235], [75, 57], [100, 115], [150, 125], [100, 116])).graph!;
  assert.deepEqual(g.values, [118, 118, 115, 116]);
});

test("a swim too short for a pace line falls back to heart rate", () => {
  const time = Array.from({ length: 200 }, (_, i) => i);
  assert.equal(buildTrace("swim", { time, heartrate: time.map(() => 120) }, laps([50, 60])).graph?.kind, "hr");
});

test("run pace leaves out stops, and rides and lifts show heart rate", () => {
  const time: number[] = [];
  const distance: number[] = [];
  const heartrate: number[] = [];
  for (let s = 0; s <= 1500; s++) {
    // Five minutes a kilometre, with a 60 s stop halfway.
    time.push(s + (s > 750 ? 60 : 0));
    distance.push(s / 0.3);
    heartrate.push(s < 750 ? 130 : 160);
  }
  const run = buildTrace("run", { time, distance, heartrate }).graph!;
  assert.equal(run.kind, "run-pace");
  assert.ok(run.values.every((v) => Math.abs(v - 300) <= 1));
  assert.equal(run.span, Math.round(1499 / 0.3));

  for (const sport of ["bike", "strength"] as const) {
    const g = buildTrace(sport, { time, distance, heartrate }).graph!;
    assert.equal(g.kind, "hr");
    assert.equal(g.values[0], 130);
    assert.equal(g.values.at(-1), 160);
  }
});

test("a manual entry has neither map nor graph, and junk rows are ignored", () => {
  assert.deepEqual(buildTrace("run", {}), { route: null, graph: null });
  assert.equal(parseTrace({ route: null, graph: null }), null);
  assert.equal(parseTrace("nope"), null);
  assert.equal(parseTrace({ route: { path: '"><script>', w: 1, h: 1 }, graph: null }), null);
});

test("a day leads with its route, then swim, bike or run over a longer lift", () => {
  const graph = { kind: "hr" as const, values: [100, 120], span: 600 };
  const lift = activity({ date: "2026-11-02", sport: "strength", movingTimeSec: 5000, trace: { route: null, graph } });
  const bike = activity({ date: "2026-11-02", sport: "bike", movingTimeSec: 1800, trace: { route: null, graph } });
  const run = activity({ date: "2026-11-02", sport: "run", movingTimeSec: 900, trace: { route: { path: "M0 0L1 1", w: 1, h: 1 }, graph: null } });
  assert.equal(leadSession([lift, bike, run])?.sport, "run");
  assert.equal(leadSession([lift, bike])?.sport, "bike");
  assert.equal(leadSession([activity({ date: "2026-11-02", sport: "run" })]), null);
});

pointDbAtFakeSupabase();
const ID = 16800000077;
const athlete = {
  slug: "filippo",
  access_token: "tok",
  refresh_token: "refresh",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
} as AthleteRow;
let backend: FakeBackend;
beforeEach(() => {
  backend = fakeBackend();
  const latlng = outAndBack(2000).map(([lat, lng]): [number, number] => [29.76 + lat, -95.37 + lng]);
  backend.streams.set(ID, {
    latlng: { data: latlng },
    time: { data: latlng.map((_, i) => i * 3) },
    distance: { data: latlng.map((_, i) => i * 10) },
  });
});
afterEach(() => backend.restore());

test("syncing an activity stores its trace, town included", async () => {
  backend.strava.set(ID, { detail: stravaDetail(ID), photos: [] });
  await syncActivity(athlete, ID);
  const { trace } = backend.traces.get(ID) as { trace: { route: object; graph: { kind: string }; place: string | null } };
  assert.deepEqual(Object.keys(trace.route).sort(), ["at", "h", "path", "w"]);
  assert.equal(trace.place, "Houston, TX");
  assert.equal(trace.graph.kind, "run-pace");
});

test("an activity hidden on Strava stores an empty trace and never asks for its streams", async () => {
  backend.strava.set(ID, { detail: stravaDetail(ID, { visibility: "only_me" }), photos: [] });
  await syncActivity(athlete, ID);
  assert.deepEqual((backend.traces.get(ID) as { trace: unknown }).trace, { route: null, graph: null });
  assert.ok(!backend.calls.some((c) => c.url.includes("/streams")));
});

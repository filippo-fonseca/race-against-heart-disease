import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { leadSession } from "../../../components/training/skyline";
import type { AthleteRow } from "../db";
import { syncActivity } from "../sync";
import { HIDE_RADIUS_M, buildRoute, buildTrace, parseTrace } from "../trace";
import { fakeBackend, pointDbAtFakeSupabase, stravaDetail, type FakeBackend } from "./fake-backend";
import { activity } from "./fixtures";

const M = 1 / 111_320; // one metre of latitude, at the equator

/** A straight line north and back south, one point every 10 m. */
function outAndBack(metres: number): [number, number][] {
  const out: [number, number][] = [];
  for (let m = 0; m <= metres; m += 10) out.push([m * M, 0]);
  return [...out, ...out.slice(0, -1).reverse()];
}

test("a route loses everything near its start and end, and keeps no coordinates", () => {
  const route = buildRoute(outAndBack(2000))!;
  assert.ok(route);
  // 2000 m out, minus the hidden 500: the 1500 m left fill the box.
  assert.equal(route.h, 100);
  assert.equal(route.w, 0);
  assert.match(route.path, /^[ML\d. ]+$/);
  assert.equal(route.path.match(/M/g)!.length, 1);
});

test("passing the start again mid-session is hidden too, splitting the line", () => {
  const north = outAndBack(2000);
  const south = outAndBack(2000).map(([lat, lng]): [number, number] => [-lat, lng]);
  const route = buildRoute([...north, ...south])!;
  assert.equal(route.path.match(/M/g)!.length, 2);
  // The gap in the middle is the hidden radius on both sides: 1000 of 4000 m.
  const ys = [...route.path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
  const gap = (HIDE_RADIUS_M * 2) / 4000;
  assert.ok(ys.every((y) => y <= 50 - gap * 45 || y >= 50 + gap * 45), "nothing is drawn around the start");
});

test("a session that never leaves the hidden radius has no map", () => {
  assert.equal(buildRoute(outAndBack(450)), null);
  assert.equal(buildRoute([]), null);
  assert.equal(buildRoute(undefined), null);
});

/** Swims at a steady pace with a rest after each entry, one sample a second. */
function swim(sets: { metres: number; per100: number }[], rest: number) {
  const time = [0];
  const distance = [0];
  for (const [k, set] of sets.entries()) {
    const base = distance.at(-1)!;
    const secs = (set.metres / 100) * set.per100;
    if (k > 0) {
      time.push(time.at(-1)! + rest);
      distance.push(base);
    }
    for (let s = 1; s <= secs; s++) {
      time.push(time.at(-1)! + 1);
      distance.push(base + (set.metres * s) / secs);
    }
  }
  return { time, distance };
}

test("swim pace is per 100 m, without the rests", () => {
  const g = buildTrace("swim", swim([{ metres: 100, per100: 120 }, { metres: 100, per100: 100 }, { metres: 100, per100: 110 }], 60)).graph!;
  assert.equal(g.kind, "swim-pace");
  assert.equal(g.values.length, 3);
  [120, 100, 110].forEach((want, i) => assert.ok(Math.abs(g.values[i] - want) <= 2, `${g.values[i]} is about ${want}`));
});

test("lengths the watch filled in at once do not count as fast swimming", () => {
  const s = swim([{ metres: 200, per100: 110 }], 0);
  for (const d of [225, 250, 275, 300]) {
    s.time.push(s.time.at(-1)! + 1);
    s.distance.push(d);
  }
  const g = buildTrace("swim", s).graph!;
  assert.ok(Math.min(...g.values) >= 105, `fastest is ${Math.min(...g.values)}`);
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
  const latlng = outAndBack(2000);
  backend.streams.set(ID, {
    latlng: { data: latlng },
    time: { data: latlng.map((_, i) => i * 3) },
    distance: { data: latlng.map((_, i) => i * 10) },
  });
});
afterEach(() => backend.restore());

test("syncing an activity stores its trace without coordinates", async () => {
  backend.strava.set(ID, { detail: stravaDetail(ID), photos: [] });
  await syncActivity(athlete, ID);
  const { trace } = backend.traces.get(ID) as { trace: { route: object; graph: { kind: string } } };
  assert.deepEqual(Object.keys(trace.route).sort(), ["h", "path", "w"]);
  assert.equal(trace.graph.kind, "run-pace");
});

test("an activity hidden on Strava stores an empty trace and never asks for its streams", async () => {
  backend.strava.set(ID, { detail: stravaDetail(ID, { visibility: "only_me" }), photos: [] });
  await syncActivity(athlete, ID);
  assert.deepEqual((backend.traces.get(ID) as { trace: unknown }).trace, { route: null, graph: null });
  assert.ok(!backend.calls.some((c) => c.url.includes("/streams")));
});

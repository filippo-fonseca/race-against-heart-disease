import assert from "node:assert/strict";
import { test } from "node:test";
import { demoSource } from "../mock";
import { analyse } from "../metrics";
import { describeEntry, gapWords, scoreReport, signed, type ScoreReport } from "../score";
import type { Plan } from "../types";
import type { Activity } from "../../training/types";
import { TRAINING_START, addDays } from "../../training/dates";

const { plan, activities, today } = demoSource();
const report = (p: Plan, acts: Activity[], on = today) => scoreReport(p, acts, analyse(p, acts, on));
const near = (a: number, b: number, what?: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what ?? "values"}: ${a} and ${b}`);

/** Strava as it would look had he done every session as written, up to `until`. */
const exact = (until: string): Activity[] =>
  plan.items
    .filter((i) => i.date <= until)
    .map((i) => ({
      ...activities[0],
      id: i.id,
      sport: i.sport,
      date: i.date,
      name: i.title,
      // Strava's swims leave the rests out, so they are always shorter than planned.
      movingTimeSec: i.minutes! * 60 * (i.sport === "swim" ? 0.7 : 1),
      distanceM: i.distanceM ?? 0,
      avgHr: null,
    }));

const isConsistent = (r: ScoreReport) => {
  near(r.reasons.reduce((n, x) => n + x.points, 0), r.gap, "reasons and gap");
  near(r.bySport.reduce((n, s) => n + s.now, 0), r.now, "sports and score");
  near(r.log[0].score, r.now, "log and score");
  for (const d of r.log) {
    near(d.entries.reduce((n, e) => n + e.points, d.fade), d.change, `change on ${d.date}`);
    for (const e of d.entries) near(e.parts.reduce((n, p) => n + p.points, 0), e.points - e.planned, `${e.title} on ${d.date}`);
  }
};

test("doing the plan exactly lands exactly on the plan", () => {
  const r = report(plan, exact(today));
  near(r.gap, 0);
  assert.ok(r.log.every((d) => d.entries.every((e) => e.verdict === "as planned")));
  near(r.raceDay.likely, r.raceDay.plan);
});

test("every point is accounted for", () => {
  isConsistent(report(plan, activities));
  isConsistent(report(plan, exact(addDays(today, -9))));
});

test("the log's closing scores are the ones the projection starts from", () => {
  const a = analyse(plan, activities, today);
  const r = scoreReport(plan, activities, a);
  for (const d of r.log.slice(1)) near(d.score, a.fitness.find((f) => f.date === d.date)!.total, d.date);
});

test("a missed session is named, costs what it was worth, and fades", () => {
  const ride = plan.items.find((i) => i.title === "Long ride" && i.date < today)!;
  const acts = exact(addDays(ride.date, 20)).filter((x) => x.id !== ride.id);
  const cost = (on: string) => {
    const r = report(plan, acts, on);
    isConsistent(r);
    return r.reasons.find((x) => x.kind === "missed")!;
  };
  const soon = cost(addDays(ride.date, 1));
  assert.deepEqual(soon.from.map((f) => [f.title, f.date]), [["Long ride", ride.date]]);
  assert.ok(soon.points < 0);
  assert.ok(cost(addDays(ride.date, 10)).points > soon.points);
});

test("a morning before training is not behind, and a finished session counts at once", () => {
  const before = report(plan, exact(addDays(today, -1)));
  near(before.gap, 0);
  assert.equal(before.log[0].change, 0);
  const after = report(plan, exact(today));
  assert.ok(after.now > before.now);
  assert.ok(after.next.sessions.length < before.next.sessions.length);
  near(after.next.all, before.next.all);
});

test("a session done a day late is moved, not missed", () => {
  const run = plan.items.find((i) => i.title === "Tempo run" && i.date < today)!;
  const late = addDays(run.date, 1);
  const acts = exact(addDays(today, -1)).map((x) => (x.id === run.id ? { ...x, date: late } : x));
  const moved: Plan = { ...plan, items: plan.items.map((i) => (i.id === run.id ? { ...i, stravaPicked: [run.id] } : i)) };
  const r = report(moved, acts);
  isConsistent(r);
  const said = r.log.filter((d) => d.date === run.date || d.date === late).flatMap((d) => d.entries.filter((e) => e.sport === "run").map(describeEntry));
  assert.deepEqual(said, ["planned for another day", "done on another day"]);
  assert.deepEqual(r.reasons.filter((x) => Math.abs(x.points) > 1e-9).map((x) => x.kind), ["moved"]);
  assert.ok(Math.abs(r.gap) < 0.05);
});

test("a skipped session still counts in the plan's line", () => {
  const ride = plan.items.find((i) => i.title === "Long ride" && i.date < today)!;
  const skipped: Plan = { ...plan, items: plan.items.map((i) => (i.id === ride.id ? { ...i, status: "skipped" as const } : i)) };
  const r = report(skipped, exact(today).filter((x) => x.id !== ride.id));
  assert.ok(r.gap < 0);
  assert.equal(r.log.flatMap((d) => d.entries).find((e) => e.verdict === "skipped")?.title, "Long ride");
});

test("it holds before day 1, on day 1 and after the race", () => {
  for (const on of [addDays(TRAINING_START, -3), TRAINING_START, "2027-04-04", "2027-04-10"]) {
    const r = report(plan, activities, on);
    assert.ok(Number.isFinite(r.now) && Number.isFinite(r.next.all) && r.series.length === 154, on);
    near(r.reasons.reduce((n, x) => n + x.points, 0), r.gap, on);
  }
});

test("signs and words", () => {
  assert.equal(signed(1.44), "+1.4");
  assert.equal(signed(-0.6), "\u22120.6");
  assert.equal(signed(-0.01), "0.0");
  assert.equal(gapWords(-2.14), "2.1 behind plan");
  assert.equal(gapWords(0.3), "right on plan");
});

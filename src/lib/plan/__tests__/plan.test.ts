import assert from "node:assert/strict";
import { test } from "node:test";
import { describeChange, fmtPlanDay, fmtPlanMin, fmtRaceTime } from "../describe";
import { PlanInputError, assertPlanDate, cleanItemPatch, estimateMinutes, scaleEasy, withScaling } from "../edit";
import { analyse, bikeTime, blockAt, doneByDate, itemState, raceEstimate, weekStats } from "../metrics";
import { matchLinks } from "../links";
import { recorded } from "../schedule";
import { demoSource, mockPlan } from "../mock";
import type { PlanItem } from "../types";
import type { Activity } from "../../training/types";
import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, weekNumber } from "../../training/dates";

const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  id: "x",
  date: "2026-11-03",
  position: 0,
  startTime: null,
  sport: "run",
  title: "Run",
  details: null,
  distanceM: 6000,
  minutes: 30,
  intensity: "easy",
  rpe: null,
  target: null,
  status: null,
  actualDistanceM: null,
  actualMinutes: null,
  stravaPicked: [],
  stravaRemoved: [],
  version: 1,
  ...over,
});
const activity = (over: Partial<Activity>): Activity => ({ ...demoSource().activities[0], sport: "run", date: "2026-11-03", movingTimeSec: 1800, distanceM: 5000, avgHr: 150, ...over });

test("a new distance scales a run's time, a ride's new time scales its distance", () => {
  assert.equal(withScaling(item(), { distanceM: 9000 }).minutes, 45);
  assert.equal(withScaling(item({ sport: "bike", distanceM: 28_000, minutes: 60 }), { minutes: 90 }).distanceM, 42_000);
  assert.deepEqual(withScaling(item(), { distanceM: 9000, minutes: 50 }), { distanceM: 9000, minutes: 50 });
  assert.deepEqual(withScaling(item(), { title: "New" }), { title: "New" });
  assert.equal(estimateMinutes("swim", 1700), 53);
  assert.equal(estimateMinutes("strength", 1000), null);
});

test("edits the plan cannot hold are refused with a reason", () => {
  assert.throws(() => assertPlanDate("2026-02-30"), PlanInputError);
  assert.throws(() => assertPlanDate("2027-04-05"), PlanInputError);
  assert.throws(() => cleanItemPatch({ title: "  " }), PlanInputError);
  assert.throws(() => cleanItemPatch({ distanceM: -1 }), PlanInputError);
  assert.throws(() => cleanItemPatch({ minutes: Number.NaN }), PlanInputError);
  assert.equal(cleanItemPatch({ rpe: "  " }).rpe, null);
});

test("Strava decides what is done, his own word overrules it", () => {
  const state = (over: Partial<PlanItem>, today: string) => {
    const it = item(over);
    return itemState(it, matchLinks([it], recorded([activity({})])), today);
  };
  assert.equal(state({}, "2026-11-10"), "done");
  assert.equal(state({ sport: "swim" }, "2026-11-10"), "missed");
  assert.equal(state({ sport: "swim" }, "2026-11-03"), "today");
  assert.equal(state({ sport: "swim" }, "2026-11-02"), "planned");
  assert.equal(state({ status: "skipped" }, "2026-11-10"), "skipped");
});

test("his actual numbers replace Strava's for that sport and day", () => {
  const done = doneByDate([activity({ sport: "bike", movingTimeSec: 5400, distanceM: 40_000 })], [item({ sport: "bike", actualMinutes: 45 })]);
  assert.equal(done.get("2026-11-03")!.bike.min, 45);
  assert.equal(done.get("2026-11-03")!.bike.m, 40_000);
});

test("lifting stays out of training hours, and two lifts on a day count once", () => {
  const items = [item(), item({ id: "a", sport: "strength", minutes: 60, distanceM: null }), item({ id: "b", sport: "strength", minutes: 15, distanceM: null })];
  const [w1] = weekStats(items, new Map());
  assert.equal(w1.plannedMin, 30);
  assert.equal(w1.planned.strength.count, 1);
});

test("editing a session moves the week, the fitness line and the projected race", () => {
  const { plan, activities, today } = demoSource();
  const before = analyse(plan, activities, today);
  const future = plan.items.find((i) => i.date > today && i.sport === "bike" && weekNumber(i.date) === 12)!;
  const edited = { ...plan, items: plan.items.map((i) => (i.id === future.id ? { ...i, minutes: (i.minutes ?? 0) + 600 } : i)) };
  const after = analyse(edited, activities, today);
  assert.equal(after.weeks[11].plannedMin, before.weeks[11].plannedMin + 600);
  assert.ok(after.fitness.at(-1)!.total > before.fitness.at(-1)!.total);
  assert.ok(after.raceDay!.totalSec < before.raceDay!.totalSec);
  assert.equal(after.raceNow!.totalSec, before.raceNow!.totalSec);
});

test("a better test result makes the projected race faster", () => {
  const base = raceEstimate(200, 1290, 120, 70);
  assert.ok(raceEstimate(220, 1290, 120, 70).totalSec < base.totalSec);
  assert.ok(raceEstimate(200, 1200, 120, 70).totalSec < base.totalSec);
  assert.ok(raceEstimate(200, 1290, 110, 70).totalSec < base.totalSec);
  assert.ok(base.lowSec < base.totalSec && base.totalSec < base.highSec);
});

test("wind and missing long sessions cost time", () => {
  assert.ok(bikeTime(170, 70, 3) > bikeTime(170, 70, 0));
  const ready = raceEstimate(200, 1290, 120, 70);
  const short = raceEstimate(200, 1290, 120, 70, { short: { swim: 0.02, bike: 0.02, run: 0.05 } });
  assert.ok(short.swimSec > ready.swimSec && short.bikeSec > ready.bikeSec && short.runSec > ready.runSec);
});

test("aero bars speed up the bike only from the day they are fitted", () => {
  const { plan, activities, today } = demoSource();
  const run = (aeroBarsFrom: string) => analyse({ ...plan, settings: { ...plan.settings, aeroBarsFrom } }, activities, today);
  const [never, later, now] = [run(""), run(RACE_DAY), run(today)];
  assert.equal(later.raceNow!.bikeSec, never.raceNow!.bikeSec);
  assert.ok(now.raceNow!.bikeSec < later.raceNow!.bikeSec);
  assert.ok(later.raceDay!.bikeSec < never.raceDay!.bikeSec);
});

test("the likely race follows how much of the plan gets done, the stretch race does not", () => {
  const { plan, activities, today } = demoSource();
  const all = analyse(plan, activities, today);
  const lazy = analyse(plan, activities.filter((a) => a.sport !== "swim" || a.date < "2026-11-10"), today);
  assert.ok(lazy.follow.swim < all.follow.swim);
  assert.ok(lazy.raceDay!.swimSec > all.raceDay!.swimSec);
  for (const a of [all, lazy]) {
    assert.ok(a.raceStretch!.totalSec < a.raceDay!.totalSec);
    assert.ok(a.race.every((w) => !w.estimate || w.stretch!.totalSec <= w.estimate.totalSec));
  }
});

test("cutting the long runs slows the projected run even when the hours stay", () => {
  const { plan, activities, today } = demoSource();
  const split = plan.items.flatMap((i) => (i.sport === "run" && i.date > today && (i.distanceM ?? 0) > 9000 ? [0, 1].map((n) => ({ ...i, id: `${i.id}-${n}`, distanceM: i.distanceM! / 2, minutes: (i.minutes ?? 0) / 2 })) : [i]));
  assert.ok(analyse({ ...plan, items: split }, activities, today).raceDay!.runSec > analyse(plan, activities, today).raceDay!.runSec);
});

test("every week of the demo plan has one block and stays inside the window", () => {
  const plan = mockPlan();
  for (let w = 1; w <= TRAINING_WEEKS; w++) assert.equal(plan.blocks.filter((b) => w >= b.startWeek && w <= b.endWeek).length, 1);
  assert.deepEqual(blockAt(plan.blocks, 6), { block: plan.blocks[1], weekOf: 2, weeks: 4 });
  assert.ok(plan.items.every((i) => i.date >= TRAINING_START && i.date <= RACE_DAY));
});

test("dates, times and changes read as he writes them", () => {
  assert.equal(fmtPlanDay("2026-11-12"), "Thu Nov 12");
  assert.equal(fmtPlanMin(140), "2h 20m");
  assert.equal(fmtRaceTime(17_100), "4:45");
  const text = describeChange({
    id: 1,
    at: "",
    by: "Filippo",
    via: "app",
    entity: "item",
    entityId: "x",
    action: "edited",
    before: { title: "Long run", sport: "run", date: "2026-11-14", distance_m: 12000, minutes: 60 },
    after: { title: "Long run", sport: "run", date: "2026-11-15", distance_m: 10000, minutes: 50 },
  });
  assert.equal(text, 'Changed "Long run" on Sat Nov 14: distance from 12 km to 10 km, time from 60 min to 50 min, date from Sat Nov 14 to Sun Nov 15');
  assert.ok(!text.includes("\u2014"));
});

test("a lighter week shortens easy runs and rides and leaves the rest alone", () => {
  const items = [
    item({ id: "run", distanceM: 12_000, minutes: 60 }),
    item({ id: "ride", sport: "bike", distanceM: 28_000, minutes: 60 }),
    item({ id: "quality", intensity: "quality" }),
    item({ id: "swim", sport: "swim", distanceM: 1700, minutes: 53 }),
    item({ id: "lift", sport: "strength", distanceM: null, minutes: 45 }),
    item({ id: "skipped", status: "skipped" }),
    item({ id: "later", date: "2026-11-20" }),
  ];
  const edits = scaleEasy(items, "2026-11-02", "2026-11-08", -10);
  assert.deepEqual(edits.map((e) => [e.item.id, e.patch]), [["run", { distanceM: 11_000 }], ["ride", { minutes: 55 }]]);
  assert.throws(() => scaleEasy(items, "2026-11-02", "2026-11-08", 80), PlanInputError);
  assert.throws(() => scaleEasy(items, "2026-11-02", "2026-11-08", 0), PlanInputError);
});

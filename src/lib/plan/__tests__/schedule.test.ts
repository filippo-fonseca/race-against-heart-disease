import assert from "node:assert/strict";
import { test } from "node:test";
import { PlanInputError, cleanItemPatch } from "../edit";
import { matchLinks } from "../links";
import { mockPlan } from "../mock";
import { fmtTime, placeDay, seasonProgress, toClock, usualStart, type Recorded } from "../schedule";
import type { PlanItem } from "../types";

const base = mockPlan().items[0];
const item = (over: Partial<PlanItem>): PlanItem => ({ ...base, startTime: null, minutes: 60, ...over });
const act = (over: Partial<Recorded>): Recorded => ({ id: "a", sport: "run", date: base.date, name: "Run", start: 420, min: 40, m: 8000, hr: 140, ...over });
const place = (items: PlanItem[], acts: Recorded[]) => placeDay(items, acts, usual, matchLinks(items, acts));
const usual = { swim: 660, bike: 480, run: 420, strength: 480 };

test("recorded sessions sit where they happened, timed ones at their time, the rest at the usual hour", () => {
  const slots = place(
    [item({ id: "run", sport: "run", position: 0 }), item({ id: "swim", sport: "swim", position: 1, startTime: "18:00" }), item({ id: "bike", sport: "bike", position: 2 })],
    [act({ start: 400 })],
  );
  const by = Object.fromEntries(slots.map((s) => [s.key, [s.start, s.from]]));
  assert.deepEqual(by, { run: [400, "strava"], swim: [1080, "set"], bike: [480, "usual"] });
});

test("untimed sessions keep the day's order and never overlap", () => {
  const slots = place([item({ id: "a", sport: "strength", position: 0 }), item({ id: "b", sport: "run", position: 1 }), item({ id: "c", sport: "bike", position: 2, startTime: "09:00" })], []);
  const at = (id: string) => slots.find((s) => s.key === id)!.start;
  assert.equal(at("a"), 480);
  assert.equal(at("b"), 600);
  assert.ok(slots.every((s) => s.lanes === 1));
});

test("sessions set to the same time share the width", () => {
  const slots = place([item({ id: "a", startTime: "08:00" }), item({ id: "b", position: 1, startTime: "08:30" }), item({ id: "c", position: 2, startTime: "12:00" })], []);
  assert.deepEqual(slots.map((s) => [s.key, s.lane, s.lanes]), [["a", 0, 2], ["b", 1, 2], ["c", 0, 1]]);
});

test("a skipped session does not claim a recording, which then shows on its own", () => {
  const slots = place([item({ id: "s", sport: "run", status: "skipped" })], [act({ id: "rec" })]);
  assert.deepEqual(slots.map((s) => [s.key, s.item === null]).sort(), [["rec", true], ["s", false]]);
});

test("usual start is the median of recent sessions", () => {
  const u = usualStart([act({ start: 400 }), act({ start: 427 }), act({ start: 1100 })]);
  assert.equal(u.run, 420);
  assert.equal(u.swim, 480);
});

test("start times are checked, and an empty one clears it", () => {
  assert.equal(cleanItemPatch({ startTime: "" }).startTime, null);
  assert.equal(cleanItemPatch({ startTime: "07:30" }).startTime, "07:30");
  assert.throws(() => cleanItemPatch({ startTime: "25:00" }), PlanInputError);
});

test("clock and season labels", () => {
  assert.deepEqual([fmtTime(450), fmtTime(720), fmtTime(0), toClock(450)], ["7:30 AM", "12 PM", "12 AM", "07:30"]);
  assert.deepEqual(seasonProgress("2026-12-23"), { day: 52, days: 154, percent: 34 });
  assert.equal(seasonProgress("2027-04-04").percent, 100);
  assert.equal(seasonProgress("2026-10-01").percent, 0);
});

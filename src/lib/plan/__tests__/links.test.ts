import assert from "node:assert/strict";
import { test } from "node:test";
import { describeChange } from "../describe";
import { PlanInputError } from "../edit";
import { editLinks, linkedByHand, matchLinks, type LinkEdit } from "../links";
import { mockPlan } from "../mock";
import { placeDay, type Recorded } from "../schedule";
import type { PlanItem } from "../types";

const TUE = "2026-11-03";
const WED = "2026-11-04";
const base = mockPlan().items[0];
const run = (id: string, over: Partial<PlanItem> = {}): PlanItem => ({ ...base, id, sport: "run", date: TUE, position: 0, status: null, ...over });
const act = (id: string, over: Partial<Recorded> = {}): Recorded => ({ id, sport: "run", date: TUE, name: id, start: 420, min: 40, m: 8000, hr: null, ...over });
const show = (items: PlanItem[], acts: Recorded[]) => Object.fromEntries(matchLinks(items, acts));

/** Applies an edit the way the store does. */
function edit(items: PlanItem[], acts: Recorded[], id: string, e: LinkEdit): PlanItem[] {
  const item = items.find((i) => i.id === id)!;
  const patch = editLinks(item, matchLinks(items, acts).get(id) ?? [], e, new Set(acts.map((a) => a.id)));
  return items.map((i) => (i.id === id ? { ...i, ...patch } : i));
}

test("sessions match by day and sport, in order", () => {
  const items = [run("am"), run("pm", { position: 1 }), run("swim", { sport: "swim" }), run("wed", { date: WED })];
  assert.deepEqual(show(items, [act("late", { start: 1000 }), act("early")]), { am: ["early"], pm: ["late"] });
});

test("a session recorded in parts gets them all, and one recording can cover two sessions", () => {
  assert.deepEqual(show([run("a")], [act("1"), act("2", { start: 500 })]), { a: ["1", "2"] });
  assert.deepEqual(show([run("a"), run("b", { position: 1 })], [act("1")]), { a: ["1"], b: ["1"] });
});

test("removing sticks, but something recorded later still matches", () => {
  const items = edit([run("a")], [act("1")], "a", { kind: "remove", id: "1" });
  assert.deepEqual(show(items, [act("1")]), {});
  assert.ok(linkedByHand(items[0]));
  assert.deepEqual(show(items, [act("1"), act("2", { start: 900 })]), { a: ["2"] });
});

test("removing from one session leaves the others alone", () => {
  const acts = [act("1"), act("2", { start: 900 })];
  const items = [run("a"), run("b", { position: 1 })];
  assert.deepEqual(show(edit(items, acts, "a", { kind: "remove", id: "1" }), acts), { b: ["2"] });
});

test("swapping two sessions the wrong way round fixes both", () => {
  const acts = [act("1"), act("2", { start: 900 })];
  assert.deepEqual(show(edit([run("a"), run("b", { position: 1 })], acts, "a", { kind: "swap", from: "1", to: "2" }), acts), { a: ["2"], b: ["1"] });
});

test("another day's activity can be picked, and that day's session loses it", () => {
  const acts = [act("w", { date: WED })];
  const items = [run("tue"), run("wed", { date: WED })];
  assert.deepEqual(show(items, acts), { wed: ["w"] });
  const after = edit(items, acts, "tue", { kind: "add", id: "w" });
  assert.deepEqual(show(after, acts), { tue: ["w"] });
  const slots = placeDay([after[1]], acts, { swim: 1, bike: 1, run: 1, strength: 1 }, matchLinks(after, acts));
  assert.deepEqual(slots.map((s) => [s.key, s.item?.id ?? null]).sort(), [["w", null], ["wed", "wed"]]);
});

test("adding keeps the automatic one, and neither comes back once removed", () => {
  const acts = [act("1"), act("w", { date: WED })];
  let items = edit([run("a")], acts, "a", { kind: "add", id: "w" });
  assert.deepEqual(show(items, acts), { a: ["1", "w"] });
  items = edit(items, acts, "a", { kind: "remove", id: "1" });
  assert.deepEqual(show(items, acts), { a: ["w"] });
  items = edit(items, acts, "a", { kind: "remove", id: "w" });
  assert.deepEqual(show(items, acts), {});
  assert.deepEqual(show(edit(items, acts, "a", { kind: "auto" }), acts), { a: ["1"] });
});

test("adding to one of two sessions sharing a recording leaves the other done", () => {
  const acts = [act("1"), act("w", { date: WED })];
  assert.deepEqual(show(edit([run("a"), run("b", { position: 1 })], acts, "a", { kind: "add", id: "w" }), acts), { a: ["1", "w"], b: ["1"] });
});

test("a whole list replaces what was there, and an empty one unlinks", () => {
  const acts = [act("1"), act("2", { start: 500 }), act("w", { date: WED })];
  assert.deepEqual(show(edit([run("a")], acts, "a", { kind: "set", ids: ["w"] }), acts), { a: ["w"] });
  assert.deepEqual(show(edit([run("a")], acts, "a", { kind: "set", ids: [] }), acts), {});
  assert.throws(() => edit([run("a")], acts, "a", { kind: "set", ids: ["nope"] }), PlanInputError);
});

test("skipped sessions match nothing until something is linked", () => {
  const items = [run("a", { status: "skipped" })];
  assert.deepEqual(show(items, [act("1")]), {});
  const [after] = edit(items, [act("1")], "a", { kind: "add", id: "1" });
  assert.equal(after.status, null);
});

test("a pick deleted from Strava falls back to matching", () => {
  assert.deepEqual(show([run("a", { stravaPicked: ["gone"] })], [act("1")]), { a: ["1"] });
});

test("the change log says it in words", () => {
  const row = { title: "Easy run", date: TUE, sport: "run", strava_picked: [], strava_removed: [] };
  const change = { id: 1, at: "", by: "Filippo", via: "app", entity: "item", entityId: "a", action: "edited", before: row, after: { ...row, strava_removed: ["123"] } } as const;
  assert.equal(describeChange(change), 'Changed the Strava activities linked to "Easy run" on Tue Nov 3');
});

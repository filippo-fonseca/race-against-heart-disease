import { test } from "node:test";
import assert from "node:assert/strict";
import { hrBins } from "../../../components/training/model";
import { sportRows, tipProps } from "../../../components/training/tips";
import type { Activity } from "../types";

test("sportRows lists only sports with time, in stack order", () => {
  assert.deepEqual(sportRows({ swim: 0, bike: 3900, run: 0, strength: 2700 }), [
    { sport: "bike", value: "1h 5m" },
    { sport: "strength", value: "45m" },
  ]);
});

test("tipProps round-trips through the data attribute", () => {
  const tip = { title: "Week 8 · Dec 21 to 27", value: "1h 5m so far" };
  assert.deepEqual(JSON.parse(tipProps(tip)["data-tip"]), tip);
});

test("hrBins counts sessions as well as minutes, with the ends open", () => {
  const act = (avgHr: number | null, min: number) => ({ avgHr, movingTimeSec: min * 60 }) as Activity;
  const bins = hrBins([act(143, 65), act(149, 30), act(82, 20), act(195, 10), act(null, 40)]);
  assert.deepEqual(bins.find((b) => b.lo === 140), { lo: 140, minutes: 95, sessions: 2 });
  assert.deepEqual(bins[0], { lo: 90, minutes: 20, sessions: 1 });
  assert.deepEqual(bins[bins.length - 1], { lo: 180, minutes: 10, sessions: 1 });
});

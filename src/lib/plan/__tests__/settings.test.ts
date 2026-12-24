import assert from "node:assert/strict";
import { test } from "node:test";
import { PlanInputError, ageOn, cleanSettings } from "../edit";

test("only the fields given are kept, trimmed", () => {
  assert.deepEqual(cleanSettings({ home: "  Example City ", weightKg: undefined }), { home: "Example City" });
});

test("profile fields can be emptied, the ones the plan needs cannot", () => {
  assert.deepEqual(cleanSettings({ heightCm: null, birthDate: "", health: "" }), { heightCm: null, birthDate: "", health: "" });
  assert.throws(() => cleanSettings({ weightKg: null as unknown as number }), PlanInputError);
  assert.throws(() => cleanSettings({ timeZone: "" }), PlanInputError);
});

test("values that cannot be right are refused in plain words", () => {
  assert.throws(() => cleanSettings({ restingHr: 300 }), /Resting heart rate has to be between 25 and 110 bpm/);
  assert.throws(() => cleanSettings({ birthDate: "2001-02-30" }), /not a birthday/);
  assert.throws(() => cleanSettings({ aeroBarsFrom: "2030-01-01" }), PlanInputError);
  assert.throws(() => cleanSettings({ timeZone: "Mars/Base" }), /not a time zone/);
});

test("age turns over on the birthday", () => {
  assert.equal(ageOn("2000-05-14", "2026-05-13"), 25);
  assert.equal(ageOn("2000-05-14", "2026-05-14"), 26);
  assert.equal(ageOn("", "2026-05-14"), null);
});

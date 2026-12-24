"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { endSession, isAdmin } from "@/lib/admin/auth";
import { PlanInputError, type ItemPatch } from "@/lib/plan/edit";
import type { LinkEdit } from "@/lib/plan/links";
import {
  addBenchmark,
  addItem,
  addNote,
  removeRow,
  reorderItem,
  scaleWeeks,
  undoChanges,
  updateBlock,
  updateItem,
  updateNote,
  updateSettings,
  updateWeek,
  type Actor,
} from "@/lib/plan/store";
import { SPORTS } from "@/lib/training/types";
import { BENCHMARK_KINDS, INTENSITIES, type PlanSettings } from "@/lib/plan/types";

/**
 * Every edit made on /plan. Each action checks the session itself: a Server
 * Action is a public endpoint, whatever page it was rendered on.
 */

const FILIPPO: Actor = { by: "Filippo", via: "app" };

export type SaveResult = { error: string | null };

async function save(work: () => Promise<unknown>): Promise<SaveResult> {
  if (!(await isAdmin())) return { error: "You're signed out. Reload the page and sign in again." };
  try {
    await work();
  } catch (err) {
    if (err instanceof PlanInputError) {
      refresh();
      return { error: err.message };
    }
    if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Something in the form isn't right." };
    console.error("[plan] save failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return { error: "It didn't save. Try again in a moment." };
  }
  refresh();
  return { error: null };
}

const text = z.string().max(8000);
/** Empty means none. */
const optionalNumber = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: "custom", message: `"${v}" is not a number.` });
      return z.NEVER;
    }
    return n;
  });
const requiredNumber = z.coerce.number({ message: "A number is missing." });
const id = z.string().min(1).max(80);

const itemForm = z.object({
  date: z.string(),
  sport: z.enum(SPORTS as unknown as [string, ...string[]]),
  title: text,
  /** "HH:MM", or empty for no set time. */
  startTime: z.string().max(5),
  details: text,
  /** Metres for swims, kilometres for runs and rides. */
  distance: optionalNumber,
  minutes: optionalNumber,
  intensity: z.enum(INTENSITIES as unknown as [string, ...string[]]),
  rpe: z.string().max(40),
  target: z.string().max(80),
  status: z.enum(["", "done", "skipped"]),
  actualDistance: optionalNumber,
  actualMinutes: optionalNumber,
});

function readItem(form: FormData): ItemPatch & { date: string; sport: "swim" | "bike" | "run" | "strength"; title: string } {
  const f = itemForm.parse(Object.fromEntries(form));
  const sport = f.sport as "swim" | "bike" | "run" | "strength";
  const metres = (v: number | null) => (v === null || sport === "strength" ? null : Math.round(sport === "swim" ? v : v * 1000));
  return {
    date: f.date,
    sport,
    title: f.title,
    startTime: f.startTime,
    details: f.details,
    distanceM: metres(f.distance),
    minutes: f.minutes,
    intensity: f.intensity as ItemPatch["intensity"],
    rpe: f.rpe,
    target: f.target,
    status: f.status === "" ? null : f.status,
    actualDistanceM: metres(f.actualDistance),
    actualMinutes: f.actualMinutes,
  };
}

export async function saveItem(itemId: string | null, version: number, form: FormData): Promise<SaveResult> {
  return save(async () => {
    const item = readItem(form);
    if (itemId === null) await addItem(item, FILIPPO);
    else await updateItem(id.parse(itemId), item, FILIPPO, requiredNumber.parse(version));
  });
}

export async function setItemStatus(itemId: string, version: number, status: "done" | "skipped" | null): Promise<SaveResult> {
  return save(() => updateItem(id.parse(itemId), { status: z.enum(["done", "skipped"]).nullable().parse(status) }, FILIPPO, requiredNumber.parse(version)));
}

const linkEdit = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), id }),
  z.object({ kind: z.literal("remove"), id }),
  z.object({ kind: z.literal("swap"), from: id, to: id }),
  z.object({ kind: z.literal("auto") }),
]);

/** Which Strava activities belong to a session. Changes the plan only, never Strava. */
export async function editStravaLinks(itemId: string, version: number, edit: LinkEdit): Promise<SaveResult> {
  return save(() => updateItem(id.parse(itemId), {}, FILIPPO, requiredNumber.parse(version), linkEdit.parse(edit)));
}

/** To another day, and to a time as well when one is given. */
export async function moveItem(itemId: string, version: number, date: string, startTime?: string): Promise<SaveResult> {
  return save(() =>
    updateItem(id.parse(itemId), { date: z.string().parse(date), startTime: z.string().optional().parse(startTime) }, FILIPPO, requiredNumber.parse(version)),
  );
}

export async function scale(fromWeek: number, toWeek: number, percent: number): Promise<SaveResult> {
  return save(() => scaleWeeks({ fromWeek: requiredNumber.parse(fromWeek), toWeek: requiredNumber.parse(toWeek), percent: requiredNumber.parse(percent) }, FILIPPO));
}

export async function reorder(itemId: string, step: -1 | 1): Promise<SaveResult> {
  return save(() => reorderItem(id.parse(itemId), step === -1 ? -1 : 1, FILIPPO));
}

export async function remove(entity: "item" | "note" | "benchmark", rowId: string): Promise<SaveResult> {
  return save(() => removeRow(z.enum(["item", "note", "benchmark"]).parse(entity), id.parse(rowId), FILIPPO));
}

export async function saveWeek(week: number, version: number, form: FormData): Promise<SaveResult> {
  return save(() =>
    updateWeek(
      requiredNumber.parse(week),
      { focus: text.parse(form.get("focus")).trim(), recovery: form.get("recovery") === "on", notes: text.parse(form.get("notes")).trim() || null },
      FILIPPO,
      requiredNumber.parse(version),
    ),
  );
}

export async function saveBlock(blockId: string, version: number, form: FormData): Promise<SaveResult> {
  return save(() =>
    updateBlock(
      id.parse(blockId),
      {
        name: text.parse(form.get("name")),
        startWeek: requiredNumber.parse(form.get("startWeek")),
        endWeek: requiredNumber.parse(form.get("endWeek")),
        focus: text.parse(form.get("focus")).trim() || null,
        keySessions: text.parse(form.get("keySessions")).trim() || null,
      },
      FILIPPO,
      requiredNumber.parse(version),
    ),
  );
}

export async function saveNote(noteId: string | null, version: number, date: string, form: FormData): Promise<SaveResult> {
  return save(async () => {
    const body = text.parse(form.get("body"));
    if (noteId === null) await addNote({ date: z.string().parse(date), kind: "note", body }, FILIPPO);
    else await updateNote(id.parse(noteId), body, FILIPPO, requiredNumber.parse(version));
  });
}

/** "20:30" or "1:45" to seconds; plain numbers pass through. */
function readResult(raw: string): number {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(raw.trim());
  const n = m ? Number(m[1]) * 60 + Number(m[2]) : Number(raw.trim());
  if (!Number.isFinite(n) || raw.trim() === "") throw new PlanInputError("Write the result as watts (250) or as minutes and seconds (20:30).");
  return n;
}

export async function saveBenchmark(form: FormData): Promise<SaveResult> {
  return save(() =>
    addBenchmark(
      {
        date: z.string().parse(form.get("date")),
        kind: z.enum(BENCHMARK_KINDS as unknown as [string, ...string[]]).parse(form.get("kind")) as (typeof BENCHMARK_KINDS)[number],
        value: readResult(z.string().parse(form.get("value"))),
        note: text.parse(form.get("note")),
      },
      FILIPPO,
    ),
  );
}

const settingsForm = z
  .object({
    goal: z.string(),
    weightKg: optionalNumber,
    thresholdHrBike: optionalNumber,
    thresholdHrRun: optionalNumber,
    heightCm: optionalNumber,
    restingHr: optionalNumber,
    maxHr: optionalNumber,
    timeZone: text,
    aeroBarsFrom: text,
    reference: text,
    name: text,
    birthDate: text,
    home: text,
    health: text,
    gear: text,
    fuel: text,
    about: text,
  })
  .partial();

/** Saves only the fields sent, so an edit Claude made to another one meanwhile stays. */
export async function saveSettings(changed: Record<string, string>): Promise<SaveResult> {
  return save(() => {
    const { goal, ...rest } = settingsForm.parse(changed);
    const patch = rest as Partial<PlanSettings>;
    if (goal !== undefined) {
      const m = /^(\d):([0-5]\d)$/.exec(goal.trim());
      if (!m) throw new PlanInputError("Write the goal as hours and minutes, like 5:30.");
      patch.goalSec = Number(m[1]) * 3600 + Number(m[2]) * 60;
    }
    return updateSettings(patch, FILIPPO);
  });
}

export async function undo(changeIds: number[]): Promise<SaveResult> {
  return save(() => undoChanges(z.array(z.number().int().positive()).min(1).max(100).parse(changeIds), FILIPPO));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/plan/login");
}

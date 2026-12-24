import { RACE_DAY, TRAINING_START, addDays, isISODate, toUTC, fromUTC } from "../training/dates";
import type { SportBucket } from "../training/types";
import type { PlanItem, PlanSettings } from "./types";

/**
 * Rules for editing a session, shared by the page's form, the Server Actions
 * and the MCP tools. Pure, so the form can show the scaled value as you type
 * and the server can apply the same rule.
 */

/** A bad edit, with a message meant for whoever made it. */
export class PlanInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanInputError";
  }
}

/** Planning rates: 5:00/km, 28 km/h, and swims at the 3:06 per 100 m his longer ones take with rests. */
const RUN_MIN_PER_KM = 5;
const BIKE_KM_PER_MIN = 28 / 60;
export const SWIM_MIN_PER_100M = 3.1;

/** Planned minutes for a distance when nothing better is known. */
export function estimateMinutes(sport: SportBucket, distanceM: number): number | null {
  if (distanceM <= 0) return null;
  if (sport === "run") return Math.round((distanceM / 1000) * RUN_MIN_PER_KM);
  if (sport === "bike") return Math.round(distanceM / 1000 / BIKE_KM_PER_MIN);
  if (sport === "swim") return Math.round((distanceM / 100) * SWIM_MIN_PER_100M);
  return null;
}

type Size = Pick<PlanItem, "sport" | "distanceM" | "minutes">;

/** The session's minutes after its distance changes, keeping the pace it was planned at. */
export function minutesForDistance(was: Size, distanceM: number | null): number | null {
  if (!distanceM) return was.minutes;
  if (!was.distanceM || !was.minutes) return estimateMinutes(was.sport, distanceM);
  return Math.max(1, Math.round((was.minutes * distanceM) / was.distanceM));
}

/** A ride is planned by time, so its (approximate) distance follows the minutes. Other sports keep theirs. */
export function distanceForMinutes(was: Size, minutes: number | null): number | null {
  if (was.sport !== "bike" || !minutes) return was.distanceM;
  const kmPerMin = was.distanceM && was.minutes ? was.distanceM / 1000 / was.minutes : BIKE_KM_PER_MIN;
  return Math.round(minutes * kmPerMin) * 1000;
}

export type ItemPatch = Partial<Omit<PlanItem, "id" | "version">>;

/**
 * Fill in what an edit implies: a new distance scales the time and a ride's
 * new time scales its distance, unless the edit sets both itself.
 */
export function withScaling(was: Size, patch: ItemPatch): ItemPatch {
  const out = { ...patch };
  const size: Size = { ...was, sport: patch.sport ?? was.sport };
  const newDistance = patch.distanceM !== undefined && patch.distanceM !== was.distanceM;
  const newMinutes = patch.minutes !== undefined && patch.minutes !== was.minutes;
  if (newDistance && !newMinutes) out.minutes = minutesForDistance(size, patch.distanceM ?? null);
  else if (newMinutes && !newDistance) out.distanceM = distanceForMinutes(size, patch.minutes ?? null);
  return out;
}

/** A week can be made at most this much lighter or bigger in one go. */
export const SCALE_LIMIT = 50;

/**
 * The edits that make a stretch of days lighter or bigger by `percent`. Only
 * easy runs and rides change: extra or missing volume belongs there, and the
 * quality sessions and swims are written out rep by rep, so scaling their
 * totals would leave the set and its distance disagreeing. Runs round to
 * 500 m and rides to 5 min; anything already marked done or skipped stays.
 */
export function scaleEasy(items: PlanItem[], from: string, to: string, percent: number): { item: PlanItem; patch: ItemPatch }[] {
  if (!Number.isFinite(percent) || percent === 0 || Math.abs(percent) > SCALE_LIMIT) {
    throw new PlanInputError(`Scale by up to ${SCALE_LIMIT}% either way.`);
  }
  const k = 1 + percent / 100;
  const to500 = (m: number) => Math.max(500, Math.round((m * k) / 500) * 500);
  const to5 = (min: number) => Math.max(5, Math.round((min * k) / 5) * 5);
  return items.flatMap((item): { item: PlanItem; patch: ItemPatch }[] => {
    if (item.date < from || item.date > to || item.intensity !== "easy" || item.status) return [];
    if (item.sport === "run" && item.distanceM) {
      const distanceM = to500(item.distanceM);
      return distanceM === item.distanceM ? [] : [{ item, patch: { distanceM } }];
    }
    if (item.sport === "bike" && item.minutes) {
      const minutes = to5(item.minutes);
      return minutes === item.minutes ? [] : [{ item, patch: { minutes } }];
    }
    return [];
  });
}

const blank = (v: string | null | undefined) => (v == null || v.trim() === "" ? null : v.trim());

/** Trim, and refuse anything the plan cannot hold. */
export function cleanItemPatch(patch: ItemPatch): ItemPatch {
  const out: ItemPatch = { ...patch };
  if (out.date !== undefined) assertPlanDate(out.date);
  if (out.title !== undefined) {
    out.title = out.title.trim();
    if (!out.title) throw new PlanInputError("Give the session a title.");
    if (out.title.length > 160) throw new PlanInputError("Keep the title under 160 characters.");
  }
  for (const k of ["details", "rpe", "target"] as const) if (out[k] !== undefined) out[k] = blank(out[k]);
  if (out.details && out.details.length > 6000) throw new PlanInputError("Keep the details under 6,000 characters.");
  if (out.startTime !== undefined) {
    out.startTime = blank(out.startTime);
    if (out.startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(out.startTime)) throw new PlanInputError("Write the start time as HH:MM, like 07:30.");
  }
  const caps = { distanceM: 300_000, actualDistanceM: 300_000, minutes: 900, actualMinutes: 900 } as const;
  for (const k of Object.keys(caps) as (keyof typeof caps)[]) {
    const v = out[k];
    if (v === undefined || v === null) continue;
    if (!Number.isFinite(v) || v < 0 || v > caps[k]) {
      throw new PlanInputError(k.endsWith("istanceM") ? "Distance has to be between 0 and 300 km." : "Time has to be between 0 and 900 minutes.");
    }
    if (v === 0) out[k] = null;
  }
  return out;
}

/** A real calendar day inside the training window. */
export function assertPlanDate(date: string): string {
  if (!isISODate(date) || fromUTC(toUTC(date)) !== date) throw new PlanInputError(`"${date}" is not a date (use YYYY-MM-DD).`);
  if (date < TRAINING_START || date > RACE_DAY) {
    throw new PlanInputError(`The plan runs from ${TRAINING_START} to ${RACE_DAY}; ${date} is outside it.`);
  }
  return date;
}

/** Notes can also land a little after race day. */
export function assertNoteDate(date: string): string {
  if (!isISODate(date) || fromUTC(toUTC(date)) !== date || date < TRAINING_START || date > addDays(RACE_DAY, 30)) {
    throw new PlanInputError(`"${date}" is not a day this plan covers (use YYYY-MM-DD).`);
  }
  return date;
}

/** Every setting: its key in training.plan_settings, what it is called, and what it may hold. */
export const SETTINGS: Record<keyof PlanSettings, { key: string; name: string; range?: [number, number]; unit?: string; optional?: boolean; max?: number }> = {
  timeZone: { key: "time_zone", name: "time zone" },
  weightKg: { key: "weight_kg", name: "weight", range: [35, 150], unit: "kg" },
  goalSec: { key: "goal_sec", name: "goal time", range: [3.5 * 3600, 8.5 * 3600], unit: "seconds" },
  thresholdHrBike: { key: "threshold_hr_bike", name: "bike threshold heart rate", range: [100, 220], unit: "bpm" },
  thresholdHrRun: { key: "threshold_hr_run", name: "run threshold heart rate", range: [100, 220], unit: "bpm" },
  aeroBarsFrom: { key: "aero_bars_from", name: "aero bars on the bike from" },
  reference: { key: "reference", name: "standing notes", max: 8000 },
  name: { key: "name", name: "name", max: 80 },
  birthDate: { key: "birth_date", name: "birthday" },
  home: { key: "home", name: "home base", max: 120 },
  heightCm: { key: "height_cm", name: "height", range: [120, 230], unit: "cm", optional: true },
  restingHr: { key: "resting_hr", name: "resting heart rate", range: [25, 110], unit: "bpm", optional: true },
  maxHr: { key: "max_hr", name: "highest heart rate", range: [120, 230], unit: "bpm", optional: true },
  health: { key: "health", name: "health notes", max: 4000 },
  gear: { key: "gear", name: "gear", max: 4000 },
  fuel: { key: "fuel", name: "food and drink", max: 4000 },
  about: { key: "about", name: "about him", max: 4000 },
};

const realDay = (d: string) => isISODate(d) && fromUTC(toUTC(d)) === d;

/** Trim, and refuse what a setting cannot hold. Fields left out stay as they are. */
export function cleanSettings(patch: Partial<PlanSettings>): Partial<PlanSettings> {
  const out: Record<string, string | number | null> = {};
  for (const [field, raw] of Object.entries(patch)) {
    if (raw === undefined) continue;
    const s = SETTINGS[field as keyof PlanSettings];
    const v = typeof raw === "string" ? raw.trim() : raw;
    const label = s.name.replace(/^./, (c) => c.toUpperCase());
    if (s.range) {
      if (v === null && s.optional) out[field] = null;
      else if (typeof v === "number" && v >= s.range[0] && v <= s.range[1]) out[field] = v;
      else if (field === "goalSec") throw new PlanInputError("The goal time has to be between 3:30 and 8:30 hours.");
      else throw new PlanInputError(`${label} has to be between ${s.range[0]} and ${s.range[1]} ${s.unit}.`);
      continue;
    }
    const text = String(v ?? "");
    if (s.max && text.length > s.max) throw new PlanInputError(`${label}: keep it under ${s.max.toLocaleString("en-US")} characters.`);
    if (field === "aeroBarsFrom" && text) assertPlanDate(text);
    if (field === "birthDate" && text && !(realDay(text) && text > "1920-01-01" && text < TRAINING_START)) {
      throw new PlanInputError(`"${text}" is not a birthday (use YYYY-MM-DD).`);
    }
    if (field === "timeZone") {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: text });
      } catch {
        throw new PlanInputError(`"${text}" is not a time zone name (try America/Chicago or America/New_York).`);
      }
    }
    out[field] = text;
  }
  return out as Partial<PlanSettings>;
}

/** Full years on a day, or null without a birthday. */
export function ageOn(birthDate: string, today: string): number | null {
  if (!birthDate) return null;
  return Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
}

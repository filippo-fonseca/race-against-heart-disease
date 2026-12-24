import type { SportBucket } from "../training/types";

/**
 * Contract for the private training plan (docs/PLAN.md). Rows live in
 * training.plan_* and are only ever read by server code.
 */

export type Intensity = "easy" | "quality" | "race";
export const INTENSITIES: readonly Intensity[] = ["easy", "quality", "race"];

/** One prescribed session. */
export interface PlanItem {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Order within the day. */
  position: number;
  /** "HH:MM" on the plan's clock, or null when no time is set. */
  startTime: string | null;
  sport: SportBucket;
  title: string;
  /** The main set, one step per line. */
  details: string | null;
  distanceM: number | null;
  /** Planned time, rests between swim repeats included. */
  minutes: number | null;
  intensity: Intensity;
  rpe: string | null;
  /** Pace or power, e.g. "4:00-4:10/km". */
  target: string | null;
  /** Null means Strava decides; set only to overrule it. */
  status: "done" | "skipped" | null;
  /** What was really done, only when Strava got it wrong. */
  actualDistanceM: number | null;
  actualMinutes: number | null;
  /** Strava activities he picked himself. Empty means matched by day and sport (links.ts). */
  stravaPicked: string[];
  /** Strava activities he took off this session, never matched to it again. */
  stravaRemoved: string[];
  version: number;
}

export interface PlanWeek {
  week: number;
  focus: string;
  recovery: boolean;
  notes: string | null;
  version: number;
}

export interface PlanBlock {
  id: string;
  name: string;
  startWeek: number;
  endWeek: number;
  focus: string | null;
  keySessions: string | null;
  version: number;
}

export type NoteKind = "briefing" | "note" | "felt";
export const NOTE_KINDS: readonly NoteKind[] = ["briefing", "note", "felt"];

export interface PlanNote {
  id: string;
  date: string;
  kind: NoteKind;
  body: string;
  by: string;
  createdAt: string;
  version: number;
}

export type BenchmarkKind = "ftp_w" | "run_5k_sec" | "swim_100_sec";
export const BENCHMARK_KINDS: readonly BenchmarkKind[] = ["ftp_w", "run_5k_sec", "swim_100_sec"];

/** A test result. The newest of each kind is where projections start. */
export interface Benchmark {
  id: string;
  date: string;
  kind: BenchmarkKind;
  value: number;
  note: string | null;
  version: number;
}

export interface PlanSettings extends Profile {
  timeZone: string;
  weightKg: number;
  /** Goal finish, seconds. */
  goalSec: number;
  /** Threshold heart rates used only to estimate load. */
  thresholdHrBike: number;
  thresholdHrRun: number;
  /** Day the bike has aero bars from (YYYY-MM-DD). Empty while none are planned. */
  aeroBarsFrom: string;
  /** Standing notes that apply to every week. */
  reference: string;
}

/** Who he is, kept with the settings. Every field may be empty: "" or null. */
export interface Profile {
  name: string;
  /** YYYY-MM-DD */
  birthDate: string;
  home: string;
  heightCm: number | null;
  restingHr: number | null;
  maxHr: number | null;
  /** Injuries, allergies, anything to train around. */
  health: string;
  /** Bike, shoes, wetsuit, watch. */
  gear: string;
  /** What he eats and drinks on long sessions, and what does not agree with him. */
  fuel: string;
  /** Anything else Claude should know about him. */
  about: string;
}

export type ChangeEntity = "item" | "week" | "block" | "note" | "benchmark" | "setting";

export interface PlanChange {
  id: number;
  at: string;
  by: string;
  via: string;
  entity: ChangeEntity;
  entityId: string;
  action: "added" | "edited" | "removed" | "restored";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface Plan {
  items: PlanItem[];
  weeks: PlanWeek[];
  blocks: PlanBlock[];
  notes: PlanNote[];
  benchmarks: Benchmark[];
  settings: PlanSettings;
}

import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, addDays, daysBetween, eachDay, weekNumber, weekStartFor } from "../training/dates";
import { SPORTS, bucketOf, type Activity, type SportBucket } from "../training/types";
import type { Benchmark, BenchmarkKind, Intensity, Plan, PlanBlock, PlanItem, PlanSettings } from "./types";

/**
 * Everything /plan and the plan MCP tools derive from the plan and Strava:
 * what got done, weekly totals, the fitness estimate and the projected race.
 * Pure and recomputed on every request, so any edit moves all of it.
 *
 * Lifting is tracked but never counts as training hours.
 */

export type Endurance = Exclude<SportBucket, "strength">;
export const ENDURANCE: readonly Endurance[] = ["swim", "bike", "run"];

export interface Amount {
  min: number;
  m: number;
  count: number;
}
export type BySport = Record<SportBucket, Amount>;

const zero = (): BySport => ({
  swim: { min: 0, m: 0, count: 0 },
  bike: { min: 0, m: 0, count: 0 },
  run: { min: 0, m: 0, count: 0 },
  strength: { min: 0, m: 0, count: 0 },
});

const enduranceMin = (b: BySport) => ENDURANCE.reduce((n, s) => n + b[s].min, 0);

/* ------------------------------------------------------------------ */
/* Done, per day                                                       */
/* ------------------------------------------------------------------ */

export interface DayDone extends BySport {
  /** Average heart rate over the day's time in each sport, when recorded. */
  hr: Partial<Record<SportBucket, number>>;
}

/**
 * What was done per day and sport. Strava is the source of truth; a session
 * with its own actual numbers replaces Strava's for that sport that day.
 */
export function doneByDate(activities: Activity[], items: PlanItem[]): Map<string, DayDone> {
  const out = new Map<string, DayDone>();
  const day = (date: string) => {
    let d = out.get(date);
    if (!d) out.set(date, (d = { ...zero(), hr: {} }));
    return d;
  };
  const beats = new Map<string, { sum: number; min: number }>();
  for (const a of activities) {
    const s = bucketOf(a.sport);
    const min = a.movingTimeSec / 60;
    if (min < 1) continue; // stubs from a mis-pressed watch
    const d = day(a.date);
    d[s].min += min;
    d[s].m += a.distanceM;
    d[s].count += 1;
    if (a.avgHr) {
      const k = `${a.date}|${s}`;
      const b = beats.get(k) ?? { sum: 0, min: 0 };
      b.sum += a.avgHr * min;
      b.min += min;
      beats.set(k, b);
      d.hr[s] = b.sum / b.min;
    }
  }
  const fixed = new Map<string, PlanItem[]>();
  for (const it of items) {
    if (it.actualDistanceM == null && it.actualMinutes == null) continue;
    const k = `${it.date}|${it.sport}`;
    fixed.set(k, [...(fixed.get(k) ?? []), it]);
  }
  for (const its of fixed.values()) {
    const { date, sport } = its[0];
    const d = day(date)[sport];
    const sum = (key: "actualDistanceM" | "actualMinutes") => its.reduce((n, i) => n + (i[key] ?? 0), 0);
    if (its.some((i) => i.actualDistanceM != null)) d.m = sum("actualDistanceM");
    if (its.some((i) => i.actualMinutes != null)) d.min = sum("actualMinutes");
    d.count = Math.max(d.count, 1);
  }
  return out;
}

export type ItemState = "done" | "missed" | "skipped" | "today" | "planned";

export function itemState(item: PlanItem, done: Map<string, DayDone>, today: string): ItemState {
  if (item.status) return item.status;
  if ((done.get(item.date)?.[item.sport].count ?? 0) > 0) return "done";
  if (item.date < today) return "missed";
  return item.date === today ? "today" : "planned";
}

/* ------------------------------------------------------------------ */
/* Weeks and blocks                                                    */
/* ------------------------------------------------------------------ */

export interface WeekStat {
  week: number;
  weekStart: string;
  planned: BySport;
  done: BySport;
  /** Swim, bike and run minutes. */
  plannedMin: number;
  doneMin: number;
  longest: Record<Endurance, { planned: number; done: number }>;
}

/** Longest session per week: metres for swims and runs, minutes for rides. */
const sizeOf = (s: Endurance, min: number, m: number) => (s === "bike" ? min : m);

export function weekStats(items: PlanItem[], done: Map<string, DayDone>): WeekStat[] {
  return Array.from({ length: TRAINING_WEEKS }, (_, i) => {
    const week = i + 1;
    const weekStart = weekStartFor(week);
    const planned = zero();
    const did = zero();
    const longest: WeekStat["longest"] = { swim: { planned: 0, done: 0 }, bike: { planned: 0, done: 0 }, run: { planned: 0, done: 0 } };
    // A lift and band work on one day are one gym visit, so strength counts days.
    const strengthDays = { planned: new Set<string>(), done: new Set<string>() };
    for (const it of items) {
      if (weekNumber(it.date) !== week) continue;
      planned[it.sport].min += it.minutes ?? 0;
      planned[it.sport].m += it.distanceM ?? 0;
      planned[it.sport].count += 1;
      if (it.sport === "strength") {
        strengthDays.planned.add(it.date);
        if (it.status === "done") strengthDays.done.add(it.date);
      } else {
        const l = longest[it.sport];
        l.planned = Math.max(l.planned, sizeOf(it.sport, it.minutes ?? 0, it.distanceM ?? 0));
      }
    }
    for (const date of eachDay(weekStart, addDays(weekStart, 6))) {
      const d = done.get(date);
      if (!d) continue;
      for (const s of SPORTS) {
        did[s].min += d[s].min;
        did[s].m += d[s].m;
        did[s].count += d[s].count;
      }
      if (d.strength.count > 0) strengthDays.done.add(date);
      for (const s of ENDURANCE) longest[s].done = Math.max(longest[s].done, sizeOf(s, d[s].min, d[s].m));
    }
    planned.strength.count = strengthDays.planned.size;
    did.strength.count = strengthDays.done.size;
    return { week, weekStart, planned, done: did, plannedMin: enduranceMin(planned), doneMin: enduranceMin(did), longest };
  });
}

/** Done over planned in the sport's own unit. Null when nothing was planned. */
export function shareDone(sport: Endurance, planned: Amount, done: Amount): number | null {
  const [p, d] = sport === "bike" ? [planned.min, done.min] : [planned.m, done.m];
  return p > 0 ? d / p : null;
}

export interface BlockPlace {
  block: PlanBlock;
  /** 1-based week inside the block. */
  weekOf: number;
  weeks: number;
}

export function blockAt(blocks: PlanBlock[], week: number): BlockPlace | null {
  const block = blocks.find((b) => week >= b.startWeek && week <= b.endWeek);
  return block ? { block, weekOf: week - block.startWeek + 1, weeks: block.endWeek - block.startWeek + 1 } : null;
}

/**
 * Planned and done up to yesterday, so a day still in progress never reads as
 * missed. `ratio` is the share of the planned training that got done, each
 * sport in its own unit (swim and run distance, bike time) weighted by its
 * planned time: Strava counts only moving time, so comparing swim hours would
 * mark every swim as cut short.
 */
export function followed(items: PlanItem[], done: Map<string, DayDone>, today: string, from: string = TRAINING_START) {
  const planned = zero();
  const did = zero();
  for (const it of items) {
    if (it.date < from || it.date >= today) continue;
    planned[it.sport].min += it.minutes ?? 0;
    planned[it.sport].m += it.distanceM ?? 0;
    planned[it.sport].count += 1;
  }
  for (const [date, d] of done) {
    if (date < from || date >= today) continue;
    for (const s of SPORTS) {
      did[s].min += d[s].min;
      did[s].m += d[s].m;
      did[s].count += d[s].count;
    }
  }
  const plannedMin = enduranceMin(planned);
  const credit = ENDURANCE.reduce((n, s) => n + (shareDone(s, planned[s], did[s]) ?? 0) * planned[s].min, 0);
  return { planned, done: did, plannedMin, doneMin: enduranceMin(did), ratio: plannedMin > 0 ? credit / plannedMin : null };
}

/* ------------------------------------------------------------------ */
/* Load and fitness (estimate)                                         */
/* ------------------------------------------------------------------ */

/**
 * Load points per hour for a planned session: about 100 would be an hour at
 * threshold. Set so an easy hour lands where his recorded easy hours do.
 */
export const PLANNED_LOAD_PER_HOUR: Record<Endurance, Record<Intensity, number>> = {
  swim: { easy: 50, quality: 60, race: 75 },
  bike: { easy: 60, quality: 72, race: 78 },
  run: { easy: 65, quality: 75, race: 85 },
};

/** Fitness is a 42-day rolling average of daily load. */
export const FITNESS_DAYS = 42;
/** A starting guess for day 1. */
const START_FITNESS: Record<Endurance, number> = { swim: 1, bike: 4, run: 14 };

export interface FitnessDay {
  date: string;
  bySport: Record<Endurance, number>;
  total: number;
  /** From the plan rather than from training already done. */
  projected: boolean;
}

function dayLoad(date: string, today: string, done: DayDone | undefined, planned: PlanItem[], settings: PlanSettings): Record<Endurance, number> {
  const out = { swim: 0, bike: 0, run: 0 };
  for (const s of ENDURANCE) {
    const d = done?.[s];
    if (date < today || (date === today && d && d.min > 0)) {
      if (!d) continue;
      const threshold = s === "bike" ? settings.thresholdHrBike : settings.thresholdHrRun;
      const hr = done?.hr[s];
      // Wrist heart rate is unreliable in the water, so swims use the easy rate.
      const perHour = s === "swim" || !hr ? PLANNED_LOAD_PER_HOUR[s].easy : 100 * Math.min(1.1, hr / threshold) ** 2;
      out[s] = (d.min / 60) * perHour;
    } else {
      for (const it of planned) {
        if (it.sport === s && it.status !== "skipped") out[s] += ((it.minutes ?? 0) / 60) * PLANNED_LOAD_PER_HOUR[s][it.intensity];
      }
    }
  }
  return out;
}

export function fitnessSeries(items: PlanItem[], done: Map<string, DayDone>, settings: PlanSettings, today: string): FitnessDay[] {
  const byDate = new Map<string, PlanItem[]>();
  for (const it of items) byDate.set(it.date, [...(byDate.get(it.date) ?? []), it]);
  const level = { ...START_FITNESS };
  return eachDay(TRAINING_START, RACE_DAY).map((date) => {
    const load = dayLoad(date, today, done.get(date), byDate.get(date) ?? [], settings);
    for (const s of ENDURANCE) level[s] += (load[s] - level[s]) / FITNESS_DAYS;
    return { date, bySport: { ...level }, total: level.swim + level.bike + level.run, projected: date >= today };
  });
}

/* ------------------------------------------------------------------ */
/* Projected race (estimate)                                           */
/* ------------------------------------------------------------------ */

/**
 * How much a sport's speed or power follows its fitness: doubling fitness is
 * worth about 3.5% in the water, 7% on the bike and 3.5% on the run. Deliberately
 * cautious, and the reason the estimate moves when the plan does.
 */
export const GAIN_EXPONENT: Record<Endurance, number> = { swim: 0.05, bike: 0.1, run: 0.05 };
/** Never project more than this away from a tested number. */
const GAIN_LIMITS = [0.92, 1.12] as const;
/** Fitness kept through a taper: the best of the last four weeks counts. */
const PEAK_WINDOW = 28;

/** Race assumptions, shown on the page next to the estimate. */
export const RACE = {
  swimM: 1900,
  bikeM: 90_000,
  runM: 21_097.5,
  /** 1,900 m straight in open water, against pool repeats with rest. */
  swimFade: 1.12,
  /** Share of FTP held for the ride. */
  bikeShare: 0.8,
  /** Running 21.1 km off the bike, on top of what the 5K predicts. */
  runOffBike: 1.13,
  transitionsSec: 6 * 60,
  /** Bike, kit and bottles. */
  gearKg: 11,
  cda: 0.28,
  crr: 0.005,
  airDensity: 1.2,
  drivetrain: 0.975,
} as const;

/** Flat, windless speed in m/s for a power, by bisection on the drag equation. */
export function bikeSpeed(watts: number, riderKg: number): number {
  const need = (v: number) => (0.5 * RACE.airDensity * RACE.cda * v ** 3 + RACE.crr * (riderKg + RACE.gearKg) * 9.81 * v) / RACE.drivetrain;
  let lo = 1;
  let hi = 25;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (need(mid) < watts) lo = mid;
    else hi = mid;
  }
  return lo;
}

export interface RaceEstimate {
  swimSec: number;
  bikeSec: number;
  runSec: number;
  totalSec: number;
  lowSec: number;
  highSec: number;
  /** The numbers the splits come from. */
  ftpW: number;
  run5kSec: number;
  swim100Sec: number;
}

export function raceEstimate(ftpW: number, run5kSec: number, swim100Sec: number, weightKg: number, spread = 0.03): RaceEstimate {
  const swimSec = (RACE.swimM / 100) * swim100Sec * RACE.swimFade;
  const bikeSec = RACE.bikeM / bikeSpeed(ftpW * RACE.bikeShare, weightKg);
  const runSec = run5kSec * (RACE.runM / 5000) ** 1.06 * RACE.runOffBike;
  const totalSec = swimSec + bikeSec + runSec + RACE.transitionsSec;
  return { swimSec, bikeSec, runSec, totalSec, lowSec: totalSec * (1 - spread), highSec: totalSec * (1 + spread), ftpW, run5kSec, swim100Sec };
}

/** The newest result of a kind on or before `date`. */
export function benchmarkAt(benchmarks: Benchmark[], kind: BenchmarkKind, date: string): Benchmark | null {
  return benchmarks.filter((b) => b.kind === kind && b.date <= date).reduce<Benchmark | null>((best, b) => (!best || b.date >= best.date ? b : best), null);
}

function gain(fitness: FitnessDay[], sport: Endurance, testedOn: string, date: string): number {
  const peak = (at: string) => {
    const i = Math.max(0, Math.min(fitness.length - 1, daysBetween(TRAINING_START, at)));
    return Math.max(...fitness.slice(Math.max(0, i - PEAK_WINDOW), i + 1).map((f) => f.bySport[sport]));
  };
  const g = (peak(date) / Math.max(0.5, peak(testedOn))) ** GAIN_EXPONENT[sport];
  return Math.min(GAIN_LIMITS[1], Math.max(GAIN_LIMITS[0], g));
}

/** The race as it would go in the shape the plan gives on `date`. Null until every sport has a test. */
export function projectRace(plan: Pick<Plan, "benchmarks" | "settings">, fitness: FitnessDay[], date: string, today: string): RaceEstimate | null {
  const ftp = benchmarkAt(plan.benchmarks, "ftp_w", date);
  const run = benchmarkAt(plan.benchmarks, "run_5k_sec", date);
  const swim = benchmarkAt(plan.benchmarks, "swim_100_sec", date);
  if (!ftp || !run || !swim) return null;
  // Less certain the further out it looks: 3% now, about 5% from three months away.
  const spread = 0.03 + 0.02 * Math.min(1, Math.max(0, daysBetween(today, date)) / 90);
  return raceEstimate(
    ftp.value * gain(fitness, "bike", ftp.date, date),
    run.value / gain(fitness, "run", run.date, date),
    swim.value / gain(fitness, "swim", swim.date, date),
    plan.settings.weightKg,
    spread,
  );
}

/** One projection per week, taken on its last day (today for the week in progress). */
export function raceSeries(plan: Pick<Plan, "benchmarks" | "settings">, fitness: FitnessDay[], today: string) {
  return Array.from({ length: TRAINING_WEEKS }, (_, i) => {
    const end = addDays(weekStartFor(i + 1), 6);
    const date = weekNumber(today) === i + 1 ? today : end;
    return { week: i + 1, date, projected: date > today, estimate: projectRace(plan, fitness, date, today) };
  });
}

/* ------------------------------------------------------------------ */
/* All of it                                                           */
/* ------------------------------------------------------------------ */

export function analyse(plan: Plan, activities: Activity[], today: string) {
  const done = doneByDate(activities, plan.items);
  const weeks = weekStats(plan.items, done);
  const week = Math.max(1, Math.min(TRAINING_WEEKS, weekNumber(today)));
  const fitness = fitnessSeries(plan.items, done, plan.settings, today);
  return {
    today,
    week,
    done,
    weeks,
    block: blockAt(plan.blocks, week),
    soFar: followed(plan.items, done, today),
    lastFourWeeks: followed(plan.items, done, today, addDays(today, -28)),
    fitness,
    race: raceSeries(plan, fitness, today),
    raceNow: projectRace(plan, fitness, today, today),
    raceDay: projectRace(plan, fitness, RACE_DAY, today),
  };
}

export type Analysis = ReturnType<typeof analyse>;

import { RACE_DAY, TRAINING_START, TRAINING_WEEKS, addDays, daysBetween, eachDay, weekNumber, weekStartFor } from "../training/dates";
import { SPORTS, bucketOf, type Activity, type SportBucket } from "../training/types";
import { SWIM_MIN_PER_100M } from "./edit";
import { matchLinks, type Links } from "./links";
import { recorded } from "./schedule";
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

/** A session is done when a Strava activity is linked to it, unless he said otherwise or wrote down what he did. */
export function itemState(item: PlanItem, links: Links, today: string): ItemState {
  if (item.status) return item.status;
  if (links.has(item.id) || item.actualDistanceM != null || item.actualMinutes != null) return "done";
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

/** Fitness, shown as the Filippo Score (score.ts), is a 42-day rolling average of daily load. */
export const FITNESS_DAYS = 42;
/** A starting guess for day 1. */
export const START_FITNESS: Record<Endurance, number> = { swim: 1, bike: 4, run: 14 };

export interface FitnessDay {
  date: string;
  bySport: Record<Endurance, number>;
  total: number;
  /** From the plan rather than from training already done. */
  projected: boolean;
}

/** Minutes of training and the load points each hour of it earned. */
export interface Effort {
  min: number;
  perHour: number;
}
export const loadOf = (e: Effort) => (e.min / 60) * e.perHour;

/** What a day's sessions of one sport ask for, skipped ones included. */
export function plannedEffort(sport: Endurance, items: PlanItem[]): Effort {
  let min = 0;
  let load = 0;
  for (const it of items) {
    if (it.sport !== sport) continue;
    min += it.minutes ?? 0;
    load += ((it.minutes ?? 0) / 60) * PLANNED_LOAD_PER_HOUR[sport][it.intensity];
  }
  return { min, perHour: min > 0 ? (load / min) * 60 : PLANNED_LOAD_PER_HOUR[sport].easy };
}

/**
 * What he did of one sport in a day, measured so that doing the plan exactly
 * earns what the plan promised. Swims count by distance at the planned pace,
 * because planned swim time holds the rests and Strava's does not. Wrist heart
 * rate is unreliable in the water, so swims, and anything recorded without a
 * heart rate, take the intensity planned that day.
 */
export function doneEffort(sport: Endurance, done: DayDone | undefined, planned: PlanItem[], settings: PlanSettings): Effort {
  const plan = plannedEffort(sport, planned);
  const d = done?.[sport];
  if (!d) return { min: 0, perHour: plan.perHour };
  if (sport === "swim") {
    const plannedM = planned.reduce((n, it) => n + (it.sport === "swim" && it.minutes ? (it.distanceM ?? 0) : 0), 0);
    const minPerM = plannedM > 0 ? plan.min / plannedM : SWIM_MIN_PER_100M / 100;
    return { min: d.m > 0 ? d.m * minPerM : d.min, perHour: plan.perHour };
  }
  const hr = done.hr[sport];
  const threshold = sport === "bike" ? settings.thresholdHrBike : settings.thresholdHrRun;
  return { min: d.min, perHour: hr ? 100 * Math.min(1.1, hr / threshold) ** 2 : plan.perHour };
}

function dayLoad(date: string, today: string, done: DayDone | undefined, planned: PlanItem[], settings: PlanSettings): Record<Endurance, number> {
  const out = { swim: 0, bike: 0, run: 0 };
  for (const s of ENDURANCE) {
    const did = date < today || (date === today && (done?.[s].min ?? 0) > 0);
    out[s] = loadOf(did ? doneEffort(s, done, planned, settings) : plannedEffort(s, planned.filter((it) => it.status !== "skipped")));
  }
  return out;
}

export function byDate(items: PlanItem[]): Map<string, PlanItem[]> {
  const out = new Map<string, PlanItem[]>();
  for (const it of items) out.set(it.date, [...(out.get(it.date) ?? []), it]);
  return out;
}

/** Share of the plan expected to get done from here on. 1 is every session. */
export type Follow = Record<Endurance, number>;
const EVERYTHING: Follow = { swim: 1, bike: 1, run: 1 };

export function fitnessSeries(items: PlanItem[], done: Map<string, DayDone>, settings: PlanSettings, today: string, follow: Follow = EVERYTHING): FitnessDay[] {
  const planned = byDate(items);
  const level = { ...START_FITNESS };
  return eachDay(TRAINING_START, RACE_DAY).map((date) => {
    const load = dayLoad(date, today, done.get(date), planned.get(date) ?? [], settings);
    for (const s of ENDURANCE) level[s] += (load[s] * (date > today ? follow[s] : 1) - level[s]) / FITNESS_DAYS;
    return { date, bySport: { ...level }, total: level.swim + level.bike + level.run, projected: date >= today };
  });
}

/* ------------------------------------------------------------------ */
/* Projected race (estimate)                                           */
/* ------------------------------------------------------------------ */

/**
 * How much a sport's speed or power follows its fitness: doubling fitness is
 * worth about 2% in the water, 6% on the bike and 3.5% on the run. Set so that
 * a build of about four months gives what studies and large training logs
 * report (docs/PLAN.md, "Projected finish").
 */
export const GAIN_EXPONENT: Record<Endurance, number> = { swim: 0.03, bike: 0.08, run: 0.05 };
/** Never project more than this away from a tested number. */
const GAIN_LIMITS = [0.92, 1.1] as const;
/** Fitness kept through a taper: the best of the last four weeks counts. */
const PEAK_WINDOW = 28;

/** Race assumptions, shown on the page next to the estimate. */
export const RACE = {
  swimM: 1900,
  bikeM: 90_000,
  runM: 21_097.5,
  /** Open water with sighting and a crowd, less what a wetsuit gives back, against pool pace. */
  swimFade: 1.09,
  /** Share of FTP held for the ride: the course is flat but exposed. */
  bikeShare: 0.78,
  /** Running 21.1 km off the bike in mild heat, on top of what the 5K predicts. */
  runOffBike: 1.11,
  /** Both, from the swim exit to the bike and from the bike to the run. */
  transitionsSec: 7 * 60,
  /** Bike, kit and bottles. */
  gearKg: 11,
  /** Road bike with clip-on aero bars: forearms down most of the way, sitting up now and then. */
  cda: 0.3,
  /** The same bike without them, between the hoods and the drops. */
  cdaNoBars: 0.35,
  crr: 0.005,
  airDensity: 1.18,
  drivetrain: 0.975,
  /** Usual wind at rider height, m/s, blowing at 45 degrees to an out-and-back course. */
  wind: 3,
} as const;

/**
 * Endurance, apart from speed: the longest session of the last eight weeks
 * against what the race asks for. Falling short costs extra time, up to
 * `penalty` with no long sessions at all. Metres for swims and runs, minutes
 * for rides.
 */
const LONG_WINDOW = 56;
const LONG: Record<Endurance, { enough: number; penalty: number }> = {
  swim: { enough: 1900, penalty: 0.06 },
  bike: { enough: 150, penalty: 0.08 },
  run: { enough: 18_000, penalty: 0.15 },
};

/** Flat speed in m/s for a power, by bisection on the drag equation. `head` and `cross` are the wind along and across the road. */
export function bikeSpeed(watts: number, riderKg: number, head = 0, cross = 0, cda: number = RACE.cda): number {
  const need = (v: number) => {
    const air = v + head;
    return (0.5 * RACE.airDensity * cda * Math.hypot(air, cross) * air * v + RACE.crr * (riderKg + RACE.gearKg) * 9.81 * v) / RACE.drivetrain;
  };
  let lo = 1;
  let hi = 25;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (need(mid) < watts) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The ride out and back: the slow half into the wind lasts longer than the fast half, so wind always costs time. */
export function bikeTime(watts: number, riderKg: number, wind: number = RACE.wind, cda: number = RACE.cda): number {
  const w = wind * Math.SQRT1_2;
  return RACE.bikeM / 2 / bikeSpeed(watts, riderKg, w, w, cda) + RACE.bikeM / 2 / bikeSpeed(watts, riderKg, -w, w, cda);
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
  raceW: number;
  run5kSec: number;
  swim100Sec: number;
}

export interface RaceConditions {
  /** How far ahead it looks, 0 (now) to 1 (three months or more): widens the range. */
  ahead?: number;
  /** Extra cost of missing long sessions, as a share of time (swim, run) or power (bike). */
  short?: Record<Endurance, number>;
  wind?: number;
  cda?: number;
}

export function raceEstimate(ftpW: number, run5kSec: number, swim100Sec: number, weightKg: number, { ahead = 0, short = { swim: 0, bike: 0, run: 0 }, wind, cda }: RaceConditions = {}): RaceEstimate {
  const raceW = ftpW * RACE.bikeShare * (1 - short.bike);
  const swimSec = (RACE.swimM / 100) * swim100Sec * (RACE.swimFade + short.swim);
  const bikeSec = bikeTime(raceW, weightKg, wind, cda);
  const runSec = run5kSec * (RACE.runM / 5000) ** 1.06 * (RACE.runOffBike + short.run);
  const totalSec = swimSec + bikeSec + runSec + RACE.transitionsSec;
  // More room on the slow side: wind, heat and a bad patch cost more than a perfect day gives back.
  return { swimSec, bikeSec, runSec, totalSec, lowSec: totalSec * (0.97 - 0.01 * ahead), highSec: totalSec * (1.04 + 0.02 * ahead), ftpW, raceW, run5kSec, swim100Sec };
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

/** Longest session per sport over the eight weeks before `date`: done up to today, then planned. The race itself never counts. */
function longestBefore(items: PlanItem[], done: Map<string, DayDone>, date: string, today: string, follow: Follow): Record<Endurance, number> {
  const from = addDays(date, -LONG_WINDOW);
  const out = { swim: 0, bike: 0, run: 0 };
  for (const [d, day] of done) {
    if (d < from || d > date || d > today) continue;
    for (const s of ENDURANCE) out[s] = Math.max(out[s], sizeOf(s, day[s].min, day[s].m));
  }
  for (const it of items) {
    if (it.sport === "strength" || it.status === "skipped" || it.date <= today || it.date < from || it.date > date || it.date === RACE_DAY) continue;
    out[it.sport] = Math.max(out[it.sport], sizeOf(it.sport, it.minutes ?? 0, it.distanceM ?? 0) * follow[it.sport]);
  }
  return out;
}

/** One way the build can go: how much of the plan gets done, and the wind on the day. */
export interface Scenario {
  follow: Follow;
  fitness: FitnessDay[];
  wind: number;
}

/** The race as it would go in the shape he is in on `date`. Null until every sport has a test. */
export function projectRace(plan: Pick<Plan, "benchmarks" | "settings" | "items">, done: Map<string, DayDone>, { fitness, follow, wind }: Scenario, date: string, today: string): RaceEstimate | null {
  const ftp = benchmarkAt(plan.benchmarks, "ftp_w", date);
  const run = benchmarkAt(plan.benchmarks, "run_5k_sec", date);
  const swim = benchmarkAt(plan.benchmarks, "swim_100_sec", date);
  if (!ftp || !run || !swim) return null;
  const bars = plan.settings.aeroBarsFrom;
  const longest = longestBefore(plan.items, done, date, today, follow);
  const short = (s: Endurance) => LONG[s].penalty * Math.max(0, 1 - longest[s] / LONG[s].enough);
  return raceEstimate(
    ftp.value * gain(fitness, "bike", ftp.date, date),
    run.value / gain(fitness, "run", run.date, date),
    swim.value / gain(fitness, "swim", swim.date, date),
    plan.settings.weightKg,
    { ahead: Math.min(1, Math.max(0, daysBetween(today, date)) / 90), short: { swim: short("swim"), bike: short("bike"), run: short("run") }, wind, cda: bars && date >= bars ? RACE.cda : RACE.cdaNoBars },
  );
}

/** The share of each sport's plan he has been getting done, never above all of it. Everything, until there is something to go by. */
export function followRate(recent: ReturnType<typeof followed>): Follow {
  const rate = (s: Endurance) => Math.min(1, Math.max(0.5, shareDone(s, recent.planned[s], recent.done[s]) ?? 1));
  return { swim: rate("swim"), bike: rate("bike"), run: rate("run") };
}

/* ------------------------------------------------------------------ */
/* All of it                                                           */
/* ------------------------------------------------------------------ */

export function analyse(plan: Plan, activities: Activity[], today: string) {
  const done = doneByDate(activities, plan.items);
  const weeks = weekStats(plan.items, done);
  const week = Math.max(1, Math.min(TRAINING_WEEKS, weekNumber(today)));
  const lastFourWeeks = followed(plan.items, done, today, addDays(today, -28));
  const fitness = fitnessSeries(plan.items, done, plan.settings, today);
  // Likely: the plan done at the rate of the last four weeks, in the usual wind. Stretch: every session done and a calm day.
  const follow = followRate(lastFourWeeks);
  const likely: Scenario = { follow, fitness: fitnessSeries(plan.items, done, plan.settings, today, follow), wind: RACE.wind };
  const stretch: Scenario = { follow: EVERYTHING, fitness, wind: 0 };
  const at = (s: Scenario, date: string) => projectRace(plan, done, s, date, today);
  return {
    today,
    week,
    done,
    /** The activities behind each session. */
    links: matchLinks(plan.items, recorded(activities)),
    weeks,
    block: blockAt(plan.blocks, week),
    soFar: followed(plan.items, done, today),
    lastFourWeeks,
    follow,
    /** If every session from here on gets done. */
    fitness,
    /** If he keeps doing the share he has been doing. */
    fitnessLikely: likely.fitness,
    /** One projection per week, taken on its last day (today for the week in progress). */
    race: weeks.map((w) => {
      const date = w.week === week ? today : addDays(w.weekStart, 6);
      return { week: w.week, date, projected: date > today, estimate: at(likely, date), stretch: at(stretch, date) };
    }),
    raceNow: at(likely, today),
    raceDay: at(likely, RACE_DAY),
    raceStretch: at(stretch, RACE_DAY),
  };
}

export type Analysis = ReturnType<typeof analyse>;

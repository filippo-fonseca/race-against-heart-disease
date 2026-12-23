import { RACE_DAY, TRAINING_START, addDays, daysBetween, eachDay, weekNumber } from "../training/dates";
import type { Activity } from "../training/types";
import { ENDURANCE, FITNESS_DAYS, PLANNED_LOAD_PER_HOUR, START_FITNESS, byDate, doneEffort, loadOf, plannedEffort, type Analysis, type Effort, type Endurance } from "./metrics";
import { recorded } from "./schedule";
import type { Plan, PlanItem } from "./types";

/**
 * The Filippo Score: the fitness estimate of metrics.ts, taken apart so every
 * point can be explained. Pure.
 *
 * Each session pours in its load / 42, and every night 1/42 of the score
 * leaks away. That makes the score a plain sum of what is left of each
 * session, so the distance to "the plan done exactly" splits without a
 * remainder into the sessions that caused it.
 */

const KEEP = 1 - 1 / FITNESS_DAYS;
/** Points a load adds to the score on the day. */
const points = (load: number) => load / FITNESS_DAYS;
/** Within this share of the planned load, a session counts as done to plan. */
const CLOSE = 0.1;

type Levels = Record<Endurance, number>;
const sum = (l: Levels) => l.swim + l.bike + l.run;

export type ReasonKind = "missed" | "extra" | "longer" | "shorter" | "harder" | "easier" | "moved";

export const REASON: Record<ReasonKind, string> = {
  missed: "Missed or skipped",
  extra: "Not in the plan",
  longer: "Longer than planned",
  shorter: "Shorter than planned",
  harder: "Harder than planned",
  easier: "Easier than planned",
  moved: "Moved to another day",
};

/** One sport on one day, against its plan. */
export interface ScoreEntry {
  date: string;
  sport: Endurance;
  title: string;
  /** Points it added that day. */
  points: number;
  /** Points the plan had for it. */
  planned: number;
  /** What became of it. */
  verdict: "as planned" | "more" | "less" | "missed" | "skipped" | "unrecorded" | "moved" | "extra";
  /** Why it differs from the plan, in points on the day. Adds up to points - planned. */
  parts: { kind: ReasonKind; points: number }[];
}

export interface ScoreDay {
  date: string;
  week: number;
  /** Score at the end of the day; for today, as it stands now. */
  score: number;
  change: number;
  /** What leaked overnight, negative. 0 for today, which is not over. */
  fade: number;
  entries: ScoreEntry[];
}

export interface Reason {
  kind: ReasonKind;
  /** What is left today of the points it won or lost. */
  points: number;
  /** The sessions behind it, biggest first. */
  from: { date: string; sport: Endurance; title: string; points: number }[];
}

export interface ScorePoint {
  date: string;
  /** If every session had been done exactly as written since day 1. */
  plan: number;
  /** What he did. Null after today. */
  done: number | null;
  /** From today on: at his recent share of the plan, and with every session done. */
  likely: number | null;
  every: number | null;
}

/** What one day's sport did to the score, and why it differs from the plan. */
function entry(date: string, sport: Endurance, items: PlanItem[], did: Effort, movedIn: string | null, extraName: string | null, a: Analysis): ScoreEntry | null {
  const mine = items.filter((i) => i.sport === sport);
  const plan = plannedEffort(sport, mine);
  const got = points(loadOf(did));
  const planned = points(loadOf(plan));
  if (got === 0 && planned === 0) return null;
  const base = { date, sport, title: mine.map((i) => i.title).join(" + "), points: got, planned };
  if (planned === 0) return { ...base, title: movedIn ?? extraName ?? "Extra session", verdict: movedIn ? "moved" : "extra", parts: [{ kind: movedIn ? "moved" : "extra", points: got }] };
  if (got === 0) {
    const verdict = mine.every((i) => i.status === "skipped") ? "skipped" : mine.some((i) => i.status === "done") ? "unrecorded" : mine.some((i) => a.links.has(i.id)) ? "moved" : "missed";
    return { ...base, verdict, parts: [{ kind: verdict === "moved" ? "moved" : "missed", points: -planned }] };
  }
  const size = points(((did.min - plan.min) / 60) * plan.perHour);
  const effort = points((did.min / 60) * (did.perHour - plan.perHour));
  const off = (got - planned) / planned;
  return {
    ...base,
    verdict: Math.abs(off) <= CLOSE ? "as planned" : off > 0 ? "more" : "less",
    parts: [
      { kind: size < 0 ? "shorter" : "longer", points: size },
      { kind: effort < 0 ? "easier" : "harder", points: effort },
    ],
  };
}

export function scoreReport(plan: Plan, activities: Activity[], a: Analysis) {
  const { today } = a;
  const planned = byDate(plan.items);
  const acts = recorded(activities);
  const itemOf = new Map(plan.items.flatMap((i) => (a.links.get(i.id) ?? []).map((id) => [id, i] as const)));

  // Walk the days up to today, once as done and once as planned.
  const start: Levels = { ...START_FITNESS };
  let done: Levels = { ...start };
  let ideal: Levels = { ...start };
  const closes: Levels[] = [];
  const log: ScoreDay[] = [];
  for (const date of today < TRAINING_START ? [] : eachDay(TRAINING_START, today < RACE_DAY ? today : RACE_DAY)) {
    const items = planned.get(date) ?? [];
    const live = date === today;
    const before = sum(done);
    const keep = live ? 1 : KEEP;
    const entries: ScoreEntry[] = [];
    const nextDone = { ...done };
    const nextIdeal = { ...ideal };
    for (const s of ENDURANCE) {
      const did = doneEffort(s, a.done.get(date), items, plan.settings);
      // Today is judged only on what is already done, so the morning never reads as behind.
      const todo = items.filter((i) => i.sport === s);
      const due = live ? todo.map((i) => ({ ...i, minutes: Math.min(1, did.min / Math.max(1, plannedEffort(s, todo).min)) * (i.minutes ?? 0) })) : todo;
      const sameDay = acts.filter((x) => x.date === date && x.sport === s);
      const from = sameDay.map((x) => itemOf.get(x.id)).find((i) => i && i.date !== date);
      const e = entry(date, s, due, did, from ? from.title : null, sameDay[0]?.name ?? null, a);
      if (e) entries.push(e);
      nextDone[s] = done[s] * keep + (e?.points ?? 0);
      nextIdeal[s] = ideal[s] * keep + (e?.planned ?? 0);
    }
    done = nextDone;
    ideal = nextIdeal;
    closes.push(done);
    log.push({ date, week: weekNumber(date), score: sum(done), change: sum(done) - before, fade: live ? 0 : before * (KEEP - 1), entries });
  }

  /** How much of a day's points is still in the score. */
  const left = (date: string) => KEEP ** Math.max(0, daysBetween(date, today < RACE_DAY ? today : RACE_DAY) - (today <= RACE_DAY ? 1 : 0));
  const reasons = new Map<ReasonKind, Reason>();
  for (const d of log) {
    for (const e of d.entries) {
      for (const p of e.parts) {
        const now = p.points * left(e.date);
        const r = reasons.get(p.kind) ?? { kind: p.kind, points: 0, from: [] };
        r.points += now;
        r.from.push({ date: e.date, sport: e.sport, title: e.title, points: now });
        reasons.set(p.kind, r);
      }
    }
  }

  // The whole window: the plan done exactly, what he did, and where it goes from here.
  let level = sum(start);
  const series: ScorePoint[] = eachDay(TRAINING_START, RACE_DAY).map((date, i) => {
    const items = planned.get(date) ?? [];
    level = level * KEEP + ENDURANCE.reduce((n, s) => n + points(loadOf(plannedEffort(s, items))), 0);
    const now = log[i] && date === today ? log[i].score : null;
    const ahead = date >= today;
    return { date, plan: level, done: log[i]?.score ?? null, likely: ahead ? (now ?? a.fitnessLikely[i].total) : null, every: ahead ? (now ?? a.fitness[i].total) : null };
  });

  const weekAgo = closes.length > 8 ? closes[closes.length - 9] : start;
  const last = a.fitness.length - 1;
  const now = sum(done);

  // The next seven days, today's remaining sessions included.
  const end = addDays(today, 6) < RACE_DAY ? addDays(today, 6) : RACE_DAY;
  const next = eachDay(today < TRAINING_START ? TRAINING_START : today, end).flatMap((date) =>
    (planned.get(date) ?? [])
      .filter((i): i is PlanItem & { sport: Endurance } => i.sport !== "strength" && i.status === null && !(date === today && (a.links.has(i.id) || (a.done.get(date)?.[i.sport].min ?? 0) > 0)))
      .map((i) => ({ date, sport: i.sport, title: i.title, points: points(loadOf(plannedEffort(i.sport, [i]))) })),
  );
  const nights = Math.max(0, daysBetween(today, end) + 1);
  const peak = series.reduce((best, p) => ((p.likely ?? 0) > (best.likely ?? 0) ? p : best));

  return {
    today,
    now,
    bySport: ENDURANCE.map((s) => ({ sport: s, now: done[s], plan: ideal[s], weekAgo: weekAgo[s], raceDay: a.fitnessLikely[last].bySport[s] })),
    weekChange: now - sum(weekAgo),
    /** Where the plan done exactly would have him, counting only what of today is done. */
    planNow: sum(ideal),
    gap: now - sum(ideal),
    /** Biggest effect first. */
    reasons: [...reasons.values()]
      .map((r) => ({ ...r, from: r.from.sort((x, y) => Math.abs(y.points) - Math.abs(x.points)) }))
      .sort((x, y) => Math.abs(y.points) - Math.abs(x.points)),
    series,
    raceDay: { likely: a.fitnessLikely[last].total, every: a.fitness[last].total, plan: series[last].plan },
    peak: { date: peak.date, score: peak.likely ?? now },
    /** Newest first. */
    log: log.toReversed(),
    next: { until: end, sessions: next, all: a.fitness[Math.max(0, daysBetween(TRAINING_START, end))].total, none: now * KEEP ** nights },
    /** Tonight's leak, and the easy running a day that would only just refill it. */
    leak: now / FITNESS_DAYS,
    holdRunMin: (now / PLANNED_LOAD_PER_HOUR.run.easy) * 60,
  };
}

export type ScoreReport = ReturnType<typeof scoreReport>;

/** What became of a session, in a few words. */
export function describeEntry(e: ScoreEntry): string {
  switch (e.verdict) {
    case "as planned":
      return "as planned";
    case "more":
    case "less": {
      const up = e.verdict === "more";
      const why = e.parts.filter((p) => (up ? p.points > 0.05 : p.points < -0.05)).map((p) => p.kind);
      return `${why.join(" and ") || (up ? "a bit more" : "a bit less")} than planned (plan ${signed(e.planned)})`;
    }
    case "missed":
      return `missed, would have added ${e.planned.toFixed(1)}`;
    case "skipped":
      return `skipped, would have added ${e.planned.toFixed(1)}`;
    case "unrecorded":
      return "marked done, but with no time recorded it adds nothing";
    case "moved":
      return e.points > 0 ? "planned for another day" : "done on another day";
    case "extra":
      return "not in the plan";
  }
}

/** Days until half of a session's points have leaked away. */
export const HALF_LIFE = Math.round(Math.log(0.5) / Math.log(KEEP));

/** "+1.4", "-0.6", "0.0": a real minus sign, and never "-0.0". */
export function signed(n: number, digits = 1): string {
  const s = Math.abs(n).toFixed(digits);
  return Number(s) === 0 ? s : `${n > 0 ? "+" : "\u2212"}${s}`;
}

/** Closer to the plan than this reads as on it. */
const ON_PLAN = 0.5;
export function gapWords(gap: number): string {
  if (Math.abs(gap) < ON_PLAN) return "right on plan";
  return `${Math.abs(gap).toFixed(1)} ${gap > 0 ? "ahead of" : "behind"} plan`;
}
